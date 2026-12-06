"""Order evidence persists without a second financial transaction."""
import copy
import tempfile
import unittest
from pathlib import Path
from test_server import server

class OrderPersistenceTest(unittest.TestCase):
    def test_evidence_roundtrip_and_link_constraints(self):
        with tempfile.TemporaryDirectory() as directory:
            server.DB_PATH = Path(directory) / 'orders.sqlite3'
            server.init_db()
            data={'schemaVersion':2,'entries':[{'id':'pay','name':'支付宝支付','date':'2026-12-06','cents':3900,'type':'expense','status':'posted','category':'其他','member':'owner','source':'支付宝','currency':'CNY'}], 'accounts':[], 'members':['owner','family'], 'taxonomy':[{'name':'资金转移','active':True,'children':[]}], 'rules':{}, 'budgets':{}, 'recurring':[], 'batches':[{'id':'batch','source':'截图导入','orders':[{'id':'order','name':'玩具订单','platform':'淘宝','orderId':'tb1','items':['宝宝玩具'],'date':'2026-12-06','member':'owner','cents':3900,'currency':'CNY','status':'linked','paymentId':'pay','category':'养娃','subcategory':'玩具','evidence':''}]}]}
            server.check_state(data)
            with server.connect() as db:
                db.execute("INSERT INTO households(id,name) VALUES('family','test')")
                server.store.persist(db,'family',data,1)
                restored=server.store.state_from_records(db,'family')
                self.assertEqual(len(restored['entries']),1)
                self.assertEqual(restored['entries'][0]['cents'],3900)
                self.assertEqual(restored['batches'][0]['orders'][0]['items'],['宝宝玩具'])
                for key,value in [('cents',4900),('member','family'),('currency','USD'),('evidence','https://invalid.example/picture'),('id','bad\"id')]:
                    bad=copy.deepcopy(data);bad['batches'][0]['orders'][0][key]=value
                    with self.assertRaises(server.APIError):server.check_state(bad)
                # Deleting a payment leaves evidence available for a later rematch.
                data['entries']=[];server.check_state(data)
                server.store.persist(db,'family',data,2)
                self.assertEqual(len(server.store.state_from_records(db,'family')['batches'][0]['orders']),1)

if __name__=='__main__':unittest.main()
