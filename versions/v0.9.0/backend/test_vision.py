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

    def test_key_normalization_and_redacted_diagnostics(self):
        self.assertEqual(vision.normalize_key(' \nBearer test-secret\r\n'), 'test-secret')
        with self.assertRaises(vision.VisionError):
            vision.normalize_key('test secret')
        for status, code in ((401, 'authentication'), (403, 'permission'), (429, 'rate_limit'), (404, 'model_or_endpoint'), (400, 'parameters'), (503, 'provider_unavailable')):
            error = vision.provider_error(status, b'{"error":{"message":"private-secret"}}')
            self.assertEqual(error.code, code)
            self.assertNotIn('private-secret', str(error))
        self.assertEqual(vision.provider_error(429, b'{"error":{"type":"insufficient_quota"}}').code, 'quota')

    def test_connectivity_reports_and_code_parameters(self):
        config = {'endpoint': 'https://api.kimi.com/coding/v1/chat/completions', 'model': 'k3.1-pro', 'api_key': 'private-secret'}
        payload = vision.build_payload(config, [])
        self.assertNotIn('temperature', payload)
        self.assertEqual(payload['reasoning_effort'], 'low')
        with patch('vision.send_model_request', return_value={'choices': [{'message': {'content': '{"ok":true}'}, 'finish_reason': 'stop'}]}) as request:
            report = vision.test_connection(config)
            self.assertTrue(report['ok'])
            self.assertNotIn('private-secret', str(report))
            sent = request.call_args[0][1]
            self.assertEqual(sent['max_tokens'], 1024)
            self.assertTrue(all(c['type'] == 'text' for c in sent['messages'][0]['content']))
        with patch('vision.send_model_request', side_effect=vision.VisionError('认证拒绝', 'authentication', 401)):
            report = vision.test_connection(config)
            self.assertEqual((report['ok'], report['code'], report['status']), (False, 'authentication', 401))
        with patch('vision.send_model_request', return_value={'choices': [{'message': {'content': ''}, 'finish_reason': 'length'}]}):
            self.assertEqual(vision.test_connection(config)['code'], 'output_limit')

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
        self.assertEqual((b['date'], b['paidAt'], b['cents']), (vision.datetime.now(vision.timezone(vision.timedelta(hours=8))).date().isoformat(), '', 0))
        self.assertTrue(b['dateDefaulted'])
        self.assertLess(b['confidence'], .9)
        self.assertEqual(result['unreadableImages'], [2])

    def test_nested_categories_and_optional_payment_time(self):
        item = {'documentType': 'payment', 'imageIndex': 0, 'name': '咖啡店', 'date': '2026-11-30', 'amount': '18.00', 'type': 'expense', 'category': '餐饮', 'subcategory': '饮料咖啡', 'confidence': .99, 'currency': 'CNY'}
        taxonomy = {'餐饮': ['饮料咖啡'], '交通': ['公交地铁']}
        entry = vision.normalize_result({'transactions': [item]}, 1, taxonomy)['transactions'][0]
        self.assertEqual((entry['category'], entry['subcategory'], entry['date']), ('餐饮', '饮料咖啡', '2026-11-30'))
        self.assertEqual(entry['confidence'], .99)
        self.assertFalse(entry['dateDefaulted'])
        invalid = vision.normalize_result({'transactions': [{**item, 'subcategory': '公交地铁', 'date': None}]}, 1, taxonomy)['transactions'][0]
        self.assertEqual(invalid['subcategory'], '')
        self.assertTrue(invalid['dateDefaulted'])
        self.assertLess(invalid['confidence'], .9)

    def test_shared_classification_rules_and_category_direction(self):
        taxonomy = {'餐饮': ['饮料咖啡'], '社交': ['请咖啡'], '专业服务': [], '交通': ['其他'], '日用购物': ['其他']}
        kinds = {'餐饮': 'expense', '社交': 'expense', '专业服务': 'income', '交通': 'expense', '日用购物': 'expense'}
        resolve = lambda category, child='', kind='expense', rules={}: vision.resolve_classification('咖啡店', kind, category, child, taxonomy, kinds, rules)
        self.assertEqual(resolve('餐饮', ' 饮料咖啡 ' )[:2], ('餐饮', '饮料咖啡'))
        self.assertEqual(resolve('饮料咖啡')[:3], ('餐饮', '饮料咖啡', 'inferred'))
        self.assertEqual(resolve('其他')[2], 'unmatched')
        self.assertEqual(resolve('专业服务')[2], 'unmatched')
        self.assertEqual(resolve('专业服务',kind='income')[0], '专业服务')
        self.assertEqual(resolve('餐饮','饮料咖啡',rules={'咖啡店': {'category':'社交','subcategory':'请咖啡'}})[:3], ('社交','请咖啡','rule'))
        self.assertEqual(resolve('餐饮','饮料咖啡',rules={'咖啡店': {'category':'已删分类'}})[0], '餐饮')

    def test_order_document_and_goods(self):
        item = {'documentType': 'order', 'platform': '淘宝', 'orderId': 'tb-1', 'items': ['宝宝玩具', 100, '<不可信图片文字>'], 'imageIndex': 0, 'name': '玩具订单', 'date': '2026-12-06', 'amount': '39.00', 'type': 'expense', 'category': '养娃', 'subcategory': '玩具', 'confidence': .98, 'currency': 'CNY'}
        record = vision.normalize_result({'transactions': [item]}, 1, {'养娃':['玩具']})['transactions'][0]
        self.assertEqual((record['documentType'],record['orderId'],record['cents']), ('order','tb-1',3900))
        self.assertEqual(record['items'], ['宝宝玩具','<不可信图片文字>'])
        unknown = vision.normalize_result({'transactions': [{**item, 'documentType': 'malformed'}]}, 1, {'养娃':['玩具']})['transactions'][0]
        self.assertEqual(unknown['documentType'], 'unknown')
        self.assertLess(unknown['confidence'], .9)

    def test_provider_change_does_not_reuse_key(self):
        previous = {'endpoint': 'https://one.example/v1/chat/completions', 'api_key': 'old-secret'}
        same = {'endpoint': previous['endpoint'], 'model': 'vision', 'apiKey': ''}
        self.assertEqual(vision.validate_config(same, previous)[2], 'old-secret')
        with self.assertRaises(vision.VisionError):
            vision.validate_config({**same, 'endpoint': 'https://two.example/v1/chat/completions'}, previous)


if __name__ == '__main__':
    unittest.main()
