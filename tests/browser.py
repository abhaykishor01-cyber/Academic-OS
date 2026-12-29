from playwright.sync_api import sync_playwright
import os

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), args=["--no-sandbox"])
    p = b.new_page(viewport={"width": 1360, "height": 840})
    p.set_default_timeout(4000)
    p.on("pageerror", lambda err: print("ERROR", err))
    p.on("console", lambda msg: print(msg.text[:180]) if msg.type == "error" else None)
    p.goto("http://127.0.0.1:8771")
    p.wait_for_selector("input[name=password]")

    def shot(t):
        p.wait_for_timeout(350)
        assert p.evaluate("document.body.scrollWidth <= innerWidth")

    def click(t):
        p.get_by_text(t, exact=True).first.click()

    def fill(k, v):
        p.locator("[name=" + k + "]").first.fill(v)

    shot("login")
    if p.locator("[name=name]").count():
        fill("name", "Test Student")
    fill("password", "temporaryTest000")
    p.locator("form button").click()
    p.wait_for_selector(".hero")
    if p.locator("[data-a=examples]").count():
        click("Load example courses")
    p.wait_for_selector(".course")
    shot("dash")
    p.set_viewport_size({"width": 390, "height": 844})
    shot("mobile")
    p.set_viewport_size({"width": 1360, "height": 840})
    click("Upload notes")
    p.locator("[name=file]").set_input_files(
        dict(
            name="Lecture.txt",
            mimeType="text/plain",
            buffer=b"HEAT TRANSFER\nConvection\nQ=h*A*dT",
        )
    )
    click("Upload and process")
    p.wait_for_selector(".viewer")
    shot("viewer")
    fill("annotation", "REVIEW")
    click("Save page")
    p.wait_for_timeout(500)
    click("Problem Solver")
    fill("q", "(x+1)^2")
    click("Calculate")
    p.wait_for_selector(".katex")
    click("Save to notebook")
    click("Save note")
    p.wait_for_selector(".conversation")
    click("Sign out")
    p.wait_for_selector("[name=password]")
    fill("password", "temporaryTest000")
    click("Sign in")
    p.wait_for_selector(".hero")
    shot("resume")
    print(p.locator("article").inner_text()[:400])
    assert "Simplify" in p.locator("article").inner_text()
    click("My Courses")
    click("New course")
    fill("name", "Heat Transfer")
    click("Save course")
    p.wait_for_selector('.topic, [data-a^="note:"]')
    p.set_viewport_size({"width": 390, "height": 844})
    shot("course")
    p.locator("header .icon").first.click()
    click("AI Professor")
    shot("prof")
    fill("question", "Explain conduction")
    click("Generate")
    p.wait_for_selector("form [role=alert]:not(:empty)")
    assert "Claude" in p.locator("#ask [role=alert]").inner_text()
