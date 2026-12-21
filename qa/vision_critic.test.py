import importlib.util
import json
import unittest
from pathlib import Path
from unittest.mock import patch


MODULE_PATH = Path(__file__).with_name("vision_critic.py")
SPEC = importlib.util.spec_from_file_location("vision_critic", MODULE_PATH)
vision_critic = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(vision_critic)


class VisionResponseTests(unittest.TestCase):
    def test_plain_json(self):
        result = vision_critic.parse_json_response('{"scores": {"responsive_integrity": 9}}')
        self.assertEqual(result["scores"]["responsive_integrity"], 9)

    def test_fenced_json(self):
        result = vision_critic.parse_json_response('```json\n{"verdict": "PASS"}\n```')
        self.assertEqual(result["verdict"], "PASS")

    def test_embedded_json_with_nested_braces_and_escaped_quotes(self):
        report = {
            "scores": {"visual_craft_and_realism": 9},
            "defects": [{"issue": 'Use a "balanced" brace and keep {this} text.'}],
        }
        raw = "Here is the report:\n" + json.dumps(report) + "\nEnd of report."
        self.assertEqual(vision_critic.parse_json_response(raw), report)

    def test_unusable_response_redacts_api_key(self):
        secret = "test-only-secret"
        with self.assertRaises(ValueError) as raised:
            vision_critic.parse_json_response("not JSON: " + secret, secret)
        self.assertNotIn(secret, str(raised.exception))
        self.assertIn("<redacted>", str(raised.exception))

    def test_request_has_output_limit_and_redacts_http_errors(self):
        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps({"choices": [{"message": {"content": '{"ok": true}'}}]}).encode()

        secret = "test-only-secret"
        with patch.object(vision_critic.urllib.request, "urlopen", return_value=FakeResponse()) as request:
            result = vision_critic.call_vision_api("https://example.test/v1", secret, "vision-model", [], "")
        self.assertEqual(result, {"ok": True})
        payload = json.loads(request.call_args.args[0].data)
        self.assertEqual(payload["max_tokens"], vision_critic.MAX_OUTPUT_TOKENS)
        self.assertNotIn("response_format", payload)

    def test_request_omits_unsupported_image_detail_and_can_enable_json_mode(self):
        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps({"choices": [{"message": {"content": '{"ok": true}'}}]}).encode()

        with patch.object(vision_critic.urllib.request, "urlopen", return_value=FakeResponse()) as request:
            vision_critic.call_vision_api(
                "https://example.test/v1", "test-only-secret", "vision-model", [], "",
                json_response_format=True,
            )
        payload = json.loads(request.call_args.args[0].data)
        self.assertEqual(payload["response_format"], {"type": "json_object"})
        content = payload["messages"][1]["content"]
        self.assertTrue(all("detail" not in part.get("image_url", {}) for part in content))


if __name__ == "__main__":
    unittest.main()
