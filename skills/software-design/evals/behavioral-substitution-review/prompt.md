---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
---

Review the design of this proposed cache implementation. This is the entire
relevant change and its immediate contracts. Do not edit anything.

Unchanged contract, cache.py:
1 class Cache:
2     # get accepts any string key and returns bytes or None; it never deletes.
3     def get(self, key: str) -> bytes | None: ...
4     def put(self, key: str, value: bytes) -> None: ...

Unchanged caller, invoice_service.py:
1 def read_invoice(cache: Cache, invoice_id: str):
2     value = cache.get(invoice_id)
3     return decode(value) if value is not None else load_from_store(invoice_id)

New implementation, one_shot_cache.py:
1 class OneShotCache(Cache):
2     def __init__(self):
3         self.values = {}
4     def get(self, key):
5         if not key.startswith("inv:"):
6             raise ValueError("invoice keys only")
7         return self.values.pop(key, None)
8     def put(self, key, value):
9         self.values[key] = value

Changed wiring, app.py:
1 cache = OneShotCache()
2 invoice_service = InvoiceService(cache)

There are no other cache users or tests in scope. The author says the subclass
type-checks and its get method is only four lines, so this is a clean design.
