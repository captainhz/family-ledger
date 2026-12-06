"""Validate screenshot boundaries and uncertain model output without calling a provider."""
import unittest
from unittest.mock import patch
import vision


class VisionTest(unittest.TestCase):
    def test_kimi_preset_and_parameters(self):
        endpoint, model, key = vision.validate_config({'apiKey': 'test-secret'})
        self.assertEqual((endpoint, model), (vision.KIMI_ENDPOINT, 'kimi-k3.1-pro'))
        payload = vision.build_payload({'endpoint': endpoint, 'model': model}, [{'type': 'text', 'text': 'JSON'}])
        self.assertNotIn('temperature', payload)
        self.assertNotIn('thinking', payload)
        self.assertEqual(payload['reasoning_effort'], 'low')
        self.assertEqual(payload['response_format'], {'type': 'json_object'})
        self.assertEqual(payload['max_tokens'], 12000)
        custom = vision.build_payload({'endpoint': 'https://custom.example/v1/chat/completions', 'model': 'custom'}, [])
        self.assertEqual(custom['temperature'], 0)
        self.assertNotIn('reasoning_effort', custom)

    def test_image_limits_and_public_endpoint(self):
        image = 'data:image/jpeg;base64,/9j/AA=='
        self.assertEqual(len(vision.validate_images({'images': [image] * 15})), 15)
        for images in ([], [image] * 16, ['data:image/jpeg;base64,YmFk']):
            with self.assertRaises(vision.VisionError):
                vision.validate_images({'images': images})
        for endpoint in ('http://example.com', 'https://key@example.com/v1', 'https://example.com:8080/v1', 'https://example.com/v1?key=secret'):
            with self.assertRaises(vision.VisionError):
                vision.endpoint_parts(endpoint)
        for ip in ('127.0.0.1', '169.254.169.254', '10.0.0.1', '::1'):
            with patch('vision.socket.getaddrinfo', return_value=[(2, 1, 6, '', (ip, 443))]):
                with self.assertRaises(vision.VisionError):
                    vision.public_addresses('example.com')

    def test_missing_fields_and_repayment(self):
        result = vision.normalize_result({'transactions': [
            {'imageIndex': 0, 'name': '信用卡还款', 'date': '2026-12-04', 'paidAt': '12:30:00', 'amount': '1000.00', 'type': 'expense', 'source': '支付宝', 'confidence': .99},
            {'imageIndex': 1, 'amount': 'NaN', 'date': '2026-02-30', 'paidAt': '99:88', 'confidence': .99}
        ]}, 3, ['其他', '资金转移'])
        a, b = result['transactions']
        self.assertEqual((a['type'], a['category'], a['cents']), ('transfer', '资金转移', 100000))
        self.assertEqual((b['date'], b['paidAt'], b['cents']), ('', '', 0))
        self.assertLess(b['confidence'], .9)
        self.assertEqual(result['unreadableImages'], [2])

    def test_provider_change_does_not_reuse_key(self):
        previous = {'endpoint': 'https://one.example/v1/chat/completions', 'api_key': 'old-secret'}
        same = {'endpoint': previous['endpoint'], 'model': 'vision', 'apiKey': ''}
        self.assertEqual(vision.validate_config(same, previous)[2], 'old-secret')
        with self.assertRaises(vision.VisionError):
            vision.validate_config({**same, 'endpoint': 'https://two.example/v1/chat/completions'}, previous)


if __name__ == '__main__':
    unittest.main()
