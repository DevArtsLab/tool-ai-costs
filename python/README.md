# ai-costs (Python port)

Python implementation of the ai-costs contract: sqlite ledger, response
cache, per-feature daily budgets. Primary backend port per
`foundation/decisions/LAB-ADR-0004`. See repo root README for usage;
the API mirrors the TypeScript port (`create_meter`, `meter.call(...)`).

```python
from ai_costs import create_meter, cacheable_system

meter = create_meter(db_path="ai-costs.sqlite", limits={"feature": 5.0})
out = meter.call(
    feature="genui-spec",
    provider="openrouter",
    model="openrouter/free",
    request_body=params,
    execute=lambda: client.messages.create(**params),
)
```
