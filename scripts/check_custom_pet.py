"""Check photo recognition, portable profiles and live pet changes through the web panel."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(page, base):
    sample_path = ROOT / "public/examples/pet-profile.json"
    sample = json.loads(sample_path.read_text(encoding="utf-8"))
    requests = []
    statuses = [401, 200]
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def provider(route):
        requests.append(route.request)
        status = statuses.pop(0)
        content = "```json\n" + json.dumps(sample, ensure_ascii=False) + "\n```"
        route.fulfill(status=status, json={"choices": [{"message": {"content": content}}]})

    def edit():
        page.locator(".pet-switch").click()
        page.locator("[data-custom-open]").click()
        expect(page.locator(".view-custom")).to_be_visible()
        expect(page.locator("[data-chat-copy]")).to_be_visible()
        page.locator(".custom-manual > summary").click()

    page.route("**/test-provider/chat/completions", provider)
    page.goto(base, wait_until="networkidle")
    edit()
    name = page.locator("#custom-name")
    notice = page.locator(".custom-message")
    page.locator("#custom-photo").set_input_files(ROOT / "public/app-icon.png")
    page.locator("#custom-endpoint").fill(base.rstrip("/") + "/test-provider")
    page.locator("#custom-model").fill("example-vision")
    page.locator("#custom-key").fill("ephemeral-test-key")
    assert requests == []
    generate = page.locator("[data-custom-generate]")
    generate.click()
    expect(notice).to_contain_text("401")
    generate.click()
    expect(name).to_have_value(sample["name"])
    assert len(requests) == 2
    request = requests[-1]
    assert request.headers["authorization"] == "Bearer ephemeral-test-key"
    assert request.post_data_json["model"] == "example-vision"
    parts = request.post_data_json["messages"][0]["content"]
    image = next(part for part in parts if part["type"] == "image_url")
    assert image["image_url"]["url"].startswith("data:image/jpeg;base64,")

    preview = page.locator("[data-custom-preview]")
    before = preview.evaluate("(canvas) => canvas.toDataURL()")
    page.locator("#custom-fur").fill("#354c69")
    assert preview.evaluate("(canvas) => canvas.toDataURL()") != before
    imported = page.locator("#custom-import")
    imported.set_input_files({"name": "invalid.json", "mimeType": "application/json",
                              "buffer": b'{"version":42}'})
    expect(notice).to_contain_text("version")
    expect(page.locator("#custom-fur")).to_have_value("#354c69")
    imported.set_input_files(sample_path)
    expect(page.locator("#custom-fur")).to_have_value(sample["furColor"])
    with page.expect_download() as download:
        page.locator("[data-custom-export]").click()
    exported = json.loads(download.value.path().read_text(encoding="utf-8"))
    assert exported == sample

    page.locator("[data-custom-save]").click()
    page.wait_for_function("window.__pet?.pet.id === 'custom'")
    expect(page.locator("#pet-name")).to_have_text(sample["name"])
    page.reload(wait_until="networkidle")
    expect(page.locator("#pet-name")).to_have_text(sample["name"])
    edit()
    expect(page.locator("#custom-key")).to_have_value("")
    name.fill("栗子二号")
    page.locator("#custom-pattern").select_option("point")
    page.locator("[data-custom-save]").click()
    page.wait_for_function("window.__pet?.pet.name === '栗子二号'")
    page.locator(".pet-switch").click()
    page.locator('[data-pet="sumi"]').click()
    page.wait_for_function("window.__pet?.pet.id === 'sumi'")
    page.reload(wait_until="networkidle")
    expect(page.locator("#pet-name")).to_have_text("墨丸")
    page.locator(".pet-switch").click()
    expect(page.locator('[data-pet="custom"]')).to_contain_text("栗子二号")
    for storage in ["localStorage", "sessionStorage"]:
        contents = page.evaluate("JSON.stringify(" + storage + ")")
        assert "data:image/" not in contents and "ephemeral-test-key" not in contents
    assert not errors, errors
    print("PASS  photo preview, recognition retry, live palette, JSON round-trip, reload, switching, private storage")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:1420/")
    parser.add_argument("--channel", default="msedge")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel, headless=True)
        try:
            check(browser.new_page(reduced_motion="reduce"), args.url)
        finally:
            browser.close()
