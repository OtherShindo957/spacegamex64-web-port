// Browser runtime for the gameplay macros compiled from space.s.
export class SpaceGame {
  constructor(program, memory, random = () => BigInt(Math.floor(Math.random() * 0x100000000))) {
    this.symbols = program.symbols;
    this.constants = program.constants;
    this.routines = program.routines;
    this.memory = new DataView(memory);
    this.registers = Array(16).fill(0n);
    this.stack = [];
    this.zero = false;
    this.carry = false;
    this.random = random;
    this.onEvent = () => {};
    this.run("INITTITLE");
  }

  get title() {
    return this.memory.getUint8(this.symbols.TITLEON) !== 0;
  }

  get spriteVersion() {
    return this.memory.getUint8(this.symbols.SPRITEVERSION);
  }

  step(keys) {
    for (const key of ["up", "down", "left", "right", "fire"]) {
      this.memory.setUint8(this.symbols["PRESSED" + key.toUpperCase()], Number(Boolean(keys[key])));
    }
    this.run(this.title ? "TITLELOGIC" : "GAMELOGIC");
  }

  address(operand, offsetIndex) {
    let address = operand[offsetIndex];
    for (let i = offsetIndex + 1; i < operand.length; i++) {
      address += Number(this.registers[operand[i]]);
    }
    return address;
  }

  width(operand) {
    return operand[0] === "reg" ? operand[2] : operand[0] === "mem" ? operand[1] : 0;
  }

  read(operand, width, parameters) {
    const [kind, index, size, shift] = operand;
    switch (kind) {
      case "imm": return BigInt(index);
      case "reg": return BigInt.asUintN(size, this.registers[index] >> BigInt(shift));
      case "arg": return parameters[index]();
      case "addr": return BigInt(this.address(operand, 1));
      case "mem": {
        const address = this.address(operand, 2);
        if (width === 64) return this.memory.getBigUint64(address, true);
        return BigInt(this.memory["getUint" + width](address, true));
      }
      default: throw new Error("Unknown operand " + kind);
    }
  }

  write(operand, width, value) {
    const narrowed = BigInt.asUintN(width, value);
    if (operand[0] === "reg") {
      const [, index, , shiftBits] = operand;
      if (width >= 32) {
        this.registers[index] = narrowed;
      } else {
        const shift = BigInt(shiftBits);
        const mask = ((1n << BigInt(width)) - 1n) << shift;
        this.registers[index] = (this.registers[index] & ~mask) | (narrowed << shift);
      }
    } else {
      const address = this.address(operand, 2);
      if (width === 64) this.memory.setBigUint64(address, narrowed, true);
      else this.memory["setUint" + width](address, Number(narrowed), true);
    }
  }

  run(name, parameters = []) {
    if (name === "COLUMNTICKEVENTS" && this.onColumn) {
      this.onColumn();
      return;
    }
    const instructions = this.routines[name];
    for (let pc = 0; pc < instructions.length;) {
      const [op, a, b] = instructions[pc++];
      switch (op) {
        case "JMP": pc = a; continue;
        case "JZ": if (this.zero) pc = a; continue;
        case "JNZ": if (!this.zero) pc = a; continue;
        case "JB": if (this.carry) pc = a; continue;
        case "JBE": if (this.carry || this.zero) pc = a; continue;
        case "JA": if (!this.carry && !this.zero) pc = a; continue;
        case "JAE": if (!this.carry) pc = a; continue;
        case "LOOP":
          this.registers[2] = BigInt.asUintN(64, this.registers[2] - 1n);
          if (this.registers[2] !== 0n) pc = a;
          continue;
        case "CALL":
          // MASM substitutes operands at their point of use in the called macro.
          this.run(a, instructions[pc - 1].slice(2).map(operand => () =>
            this.read(operand, this.width(operand) || 64, parameters)));
          continue;
        case "EVENT": this.onEvent(a); continue;
        case "END_FRAME": this.onEvent(a); return;
        case "TITLE_IMAGE": continue;  // The canvas presents the original title layers.
        case "RNG":
          this.registers[0] = this.random();
          this.registers[2] = 16n;
          this.carry = true;
          this.zero = false;
          continue;
      }

      const width = this.width(a) || (b && this.width(b)) || 64;
      if (op === "MOV" || op === "LEA") {
        this.write(a, width, this.read(b, width, parameters));
        continue;
      }
      if (op === "POP") {
        this.write(a, width, this.stack.pop());
        continue;
      }

      const left = this.read(a, width, parameters);
      if (op === "PUSH") {
        this.stack.push(left);
        continue;
      }
      if (op === "MUL") {
        const product = this.registers[0] * left;
        this.registers[0] = BigInt.asUintN(64, product);
        this.registers[3] = product >> 64n;
        this.carry = this.registers[3] !== 0n;
        continue;
      }
      if (op === "DIV") {
        const dividend = (this.registers[3] << 64n) | this.registers[0];
        this.registers[0] = dividend / left;
        this.registers[3] = dividend % left;
        continue;
      }

      const right = b ? BigInt.asUintN(width, this.read(b, width, parameters)) : 1n;
      let result;
      switch (op) {
        case "ADD": result = left + right; this.carry = result !== BigInt.asUintN(width, result); break;
        case "SUB":
        case "CMP": result = left - right; this.carry = left < right; break;
        case "INC": result = left + 1n; break;
        case "DEC": result = left - 1n; break;
        case "AND":
        case "TEST": result = left & right; this.carry = false; break;
        case "OR": result = left | right; this.carry = false; break;
        case "XOR": result = left ^ right; this.carry = false; break;
        case "SHL":
        case "SHR": {
          const count = right & (width === 64 ? 63n : 31n);
          if (count === 0n) continue;
          result = op === "SHL" ? left << count : left >> count;
          this.carry = op === "SHL"
            ? Boolean((left << count) >> BigInt(width) & 1n)
            : Boolean(left >> (count - 1n) & 1n);
          break;
        }
        default: throw new Error(`Unsupported instruction ${op} in ${name}`);
      }
      this.zero = BigInt.asUintN(width, result) === 0n;
      if (op !== "TEST" && op !== "CMP") this.write(a, width, result);
    }
  }
}
