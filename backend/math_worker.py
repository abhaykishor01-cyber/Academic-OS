"""Isolated calculator. Never pass arbitrary input to sympify or eval."""

import ast, json, sys, re, math
import sympy as s

if sys.platform.startswith("linux"):
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (700000000, 700000000))
ops = {
    ast.Add: lambda a, b: a + b,
    ast.Sub: lambda a, b: a - b,
    ast.Mult: lambda a, b: a * b,
    ast.Div: lambda a, b: a / b,
}
functions = {
    k: getattr(s, k)
    for k in "sin cos tan asin acos atan sqrt log exp Abs sinh cosh".split()
}


def read(t):
    if (
        isinstance(t, ast.Constant)
        and type(t.value) in (float, int)
        and abs(t.value) < 1e12
    ):
        return s.Rational(str(t.value))
    if isinstance(t, ast.Name) and re.fullmatch("[a-zA-Z]{1,8}", t.id):
        return {"pi": s.pi, "E": s.E}.get(t.id, s.Symbol(t.id))
    if isinstance(t, ast.UnaryOp) and isinstance(t.op, ast.USub):
        return -read(t.operand)
    if isinstance(t, ast.BinOp):
        a, b = read(t.left), read(t.right)
        if isinstance(t.op, ast.Pow):
            if (
                not b.is_number
                or abs(b) > 100
                or any(isinstance(u, ast.Pow) for u in ast.walk(t.left))
            ):
                raise ValueError()
            return a**b
        return ops[type(t.op)](a, b)
    if (
        isinstance(t, ast.Call)
        and isinstance(t.func, ast.Name)
        and len(t.args) == 1
        and not t.keywords
    ):
        return functions[t.func.id](read(t.args[0]))
    raise ValueError()


def parse(text):
    return read(ast.parse(text.strip().replace("^", "**"), mode="eval").body)


def compute(mode, q, v):
    if mode == "Convert":
        import pint

        a, b = q.split(" to ")
        if not re.fullmatch(r"[-+\d.]+ [A-Za-z/* 0-9^]+", a) or not re.fullmatch(
            "[A-Za-z/* 0-9^]+", b
        ):
            raise ValueError()
        if any(int(i) > 100 for i in re.findall(r"\d+", a.split(" ", 1)[1] + b)):
            raise ValueError()
        u = pint.UnitRegistry(autoconvert_offset_to_baseunit=True)
        val = u.Quantity(a).to(b)
        return str(val) + " · " + str(val.dimensionality)
    if not re.fullmatch("[a-zA-Z]", v):
        raise ValueError()
    x = s.Symbol(v)
    if mode in ["Inverse", "Determinant", "Transpose"]:
        mat = ast.parse(q, mode="eval").body
        if not isinstance(mat, ast.List) or len(mat.elts) > 6:
            raise ValueError()
        a = s.Matrix([[read(y) for y in r.elts] for r in mat.elts])
        result = {"Inverse": a.inv, "Determinant": a.det, "Transpose": a.transpose}[
            mode
        ]()
    else:
        a = parse(q.split("=")[0]) if mode == "Solve" else parse(q)
        if mode == "Solve" and "=" in q:
            a -= parse(q.split("=", 1)[1])
        if mode == "Plot":
            points = []
            for i in range(-100, 101):
                try:
                    y = float(a.subs(x, i / 10))
                    points.append(y if math.isfinite(y) and abs(y) < 1e6 else None)
                except Exception:
                    points.append(None)
            if not any(p is not None for p in points):
                raise ValueError()
            return points
        result = {
            "Simplify": lambda: s.simplify(a),
            "Solve": lambda: s.solveset(a, x, domain=s.S.Reals),
            "Integrate": lambda: s.integrate(a, x),
            "Differentiate": lambda: s.diff(a, x),
            "Evaluate": lambda: s.N(a),
        }[mode]()
    out = "$$" + s.latex(result) + (" + C" if mode == "Integrate" else "") + "$$"
    if getattr(result, "is_number", False):
        out += "\n\nApproximation $" + s.latex(s.N(result, 10)) + "$"
    return out


if __name__ == "__main__":
    print(json.dumps(compute(*json.load(sys.stdin))))
