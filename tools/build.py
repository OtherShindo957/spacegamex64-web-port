#!/usr/bin/env python3
"""Build the browser game's program and initial memory from the MASM source."""

import gzip
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "space.s"
OUTPUT = ROOT / "docs"
HEX = re.compile(r"\b([0-9][\dA-F]*)H\b")
SIZES = {"BYTE": 8, "WORD": 16, "DWORD": 32, "QWORD": 64}
DATA_SIZES = {"DB": 8, "DW": 16, "DD": 32, "DQ": 64}
REGISTERS = {}


def register_family(index, *aliases):
    for name, width, shift in aliases:
        REGISTERS[name] = [index, width, shift]


for index, letter in enumerate("ABCD"):
    register_family(index, ("R" + letter + "X", 64, 0),
                    ("E" + letter + "X", 32, 0), (letter + "X", 16, 0),
                    (letter + "L", 8, 0), (letter + "H", 8, 8))
for index in range(8, 16):
    name = f"R{index}"
    register_family(index, (name, 64, 0), (name + "D", 32, 0),
                    (name + "W", 16, 0), (name + "B", 8, 0))


def number(value):
    return int(value[:-1], 16) if HEX.fullmatch(value) else int(value, 10)


def data_value(value):
    value = value.strip()
    if value == "?":
        return 0
    if value.startswith("'") and value.endswith("'"):
        return ord(value[1:-1])
    return number(value)


def load_memory(data_lines):
    symbols, constants, structs = {}, {}, {}
    memory = bytearray(64)  # Keep zero distinct from all valid addresses.
    struct_name = None
    for line in data_lines:
        if line.startswith("INCLUDE "):
            path = ROOT / line.split(maxsplit=1)[1].lower()
            # Some archive filenames contain uppercase characters.
            path = next(item for item in path.parent.iterdir() if item.name.lower() == path.name + ".gz")
            content = gzip.decompress(path.read_bytes()).decode("ascii")
            label = content.split()[0].upper()
            symbols[label] = (len(memory), 8)
            memory.extend(int(value, 16) for value in re.findall(r"([0-9A-F]+)H\b", content, re.I))
            continue
        match = re.fullmatch(r"(\w+@?)\s+(?:EQU|=)\s+(\S+)", line)
        if match:
            name, value = match.groups()
            constants[name] = number(value)
            continue
        if line.endswith(" STRUCT"):
            struct_name = line.split()[0]
            structs[struct_name] = 0
            continue
        if line.endswith(" ENDS"):
            struct_name = None
            continue
        match = re.fullmatch(r"(?:(\w+@?)\s+)?(DB|DW|DD|DQ)\s+(.+)", line)
        if match:
            name, directive, values = match.groups()
            width = DATA_SIZES[directive]
            if struct_name:
                structs[struct_name] += width // 8
                continue
            if name:
                symbols[name] = (len(memory), width)
            repeat = re.fullmatch(r"(\S+)\s+DUP\s*\(\s*(.*?)\s*\)", values)
            if repeat:
                count, value = repeat.groups()
                memory.extend(data_value(value).to_bytes(width // 8, "little") * number(count))
            else:
                for value in re.findall(r"'[^']'|[^,]+", values):
                    memory.extend(data_value(value).to_bytes(width // 8, "little"))
            continue
        match = re.fullmatch(r"(\w+)\s+(\w+)\s+(\S+)\s+DUP\(<\s*>\)", line)
        if match:
            name, kind, count = match.groups()
            symbols[name] = (len(memory), 0)
            memory.extend(bytes(structs[kind] * number(count)))
            continue
        raise ValueError(f"Unrecognized data declaration: {line}")
    return memory, symbols, constants


def compile_program(lines, symbols, constants):
    macros = {}
    current = None
    for line in lines:
        constant = re.fullmatch(r"(\w+) EQU (\S+)", line)
        if constant:
            key, value = constant.groups()
            constants[key] = number(value)
            continue
        declaration = re.fullmatch(r"(\w+) MACRO\s*(.*)", line)
        if declaration:
            current, arguments = declaration.groups()
            macros[current] = (arguments.split(", ") if arguments else [], [])
        elif line == "ENDM":
            current = None
        elif current and not line.startswith("LOCAL "):
            macros[current][1].append(line)

    def address(expression):
        # Every effective address uses sums of constants and register values.
        registers = []
        offset = 0
        for term in expression.replace(" ", "").split("+"):
            if term in REGISTERS:
                registers.append(REGISTERS[term][0])
                continue
            product = 1
            for factor in term.split("*"):
                if factor in constants:
                    product *= constants[factor]
                elif factor in symbols:
                    product *= symbols[factor][0]
                else:
                    product *= number(factor)
            offset += product
        return [offset, *registers]

    def operand(value, parameters, effective_address=False):
        if " PTR " in value and value.split(" PTR ")[1] in REGISTERS:
            value = value.split(" PTR ")[1]
        if value in parameters:
            return ["arg", parameters.index(value)]
        if value in REGISTERS:
            return ["reg", *REGISTERS[value]]
        if value in constants:
            return ["imm", str(constants[value])]
        if effective_address or "[" in value or value in symbols:
            match = re.fullmatch(r"(?:(BYTE|WORD|DWORD|QWORD) PTR )?\[([^\]]+)\]", value)
            if match:
                size, expression = match.groups()
                width = SIZES[size] if size else 0
            else:
                expression = value
                width = symbols[value][1]
            return ["addr"] + address(expression) if effective_address else ["mem", width, *address(expression)]
        return ["imm", str(number(value))]

    jumps = {"JMP", "JZ", "JNZ", "JB", "JBE", "JA", "JAE", "LOOP"}
    instructions = {"MOV", "LEA", "CMP", "TEST", "ADD", "SUB", "INC", "DEC",
                    "AND", "OR", "XOR", "SHL", "SHR", "PUSH", "POP", "MUL", "DIV"}
    web_events = {
        ("FIREBOLT", "FIREINTHEHOLE:"): "fire",
        ("CHECKHITBOXES", "NORMALENEMYHIT:"): "enemy",
    }
    routines = {}
    pending = ["INITTITLE", "TITLELOGIC", "GAMELOGIC"]
    while pending:
        name = pending.pop()
        if name in routines:
            continue
        parameters, body = macros[name]
        labels = {}
        code = []
        for line in body:
            if line.endswith(":"):
                labels[line[:-1]] = len(code)
                event = web_events.get((name, line))
                if event:
                    code.append(["EVENT", event])
                continue
            mnemonic, _, arguments = line.partition(" ")
            operands = [value.strip() for value in arguments.split(",")] if arguments else []
            if mnemonic == "BLTRECT":
                continue  # Firmware clears the video display here.
            if mnemonic == "BLTBUFF":
                code.append(["TITLE_IMAGE"])
                continue
            if mnemonic == "RNG":
                code.append(["RNG"])
                continue
            if mnemonic in jumps:
                code.append([mnemonic, arguments])
            elif mnemonic in macros:
                if name == "GAMELOGIC" and mnemonic == "RESETGAME":
                    code.append(["END_FRAME", "crash-complete"])
                    continue
                pending.append(mnemonic)
                code.append(["CALL", mnemonic, *[operand(value, parameters) for value in operands]])
            elif mnemonic in instructions:
                code.append([mnemonic, *[operand(value, parameters, mnemonic == "LEA" and index == 1)
                                         for index, value in enumerate(operands)]])
            else:
                raise ValueError(f"{name}: unsupported instruction {line}")
        for instruction in code:
            if instruction[0] in jumps:
                instruction[1] = labels[instruction[1]]
        routines[name] = code
    return routines


def main():
    lines = [" ".join(line.partition(";")[0].upper().split())
             for line in SOURCE.read_text().splitlines()]
    lines = [line for line in lines if line]
    memory, symbols, constants = load_memory(lines[1:lines.index(".CODE")])
    routines = compile_program(lines, symbols, constants)
    program = json.dumps({"symbols": {name: address for name, (address, _) in symbols.items()},
                          "constants": constants, "routines": routines}, separators=(",", ":"))
    OUTPUT.mkdir(exist_ok=True)
    (OUTPUT / "program.bin").write_bytes(gzip.compress(program.encode("utf-8"), mtime=0))
    (OUTPUT / "memory.bin").write_bytes(gzip.compress(memory, mtime=0))


if __name__ == "__main__":
    main()
