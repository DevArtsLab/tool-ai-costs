"""Feature -> model routing table (LAB-ADR-0003 item 3). Lives in a JSON
file, not at call sites: highest-cost features get tested against a
cheaper model by editing the table, not the code.
Path: AI_COSTS_ROUTING env, default ./ai-costs.routing.json.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import cast


def routing_path() -> str:
    return os.environ.get("AI_COSTS_ROUTING", "ai-costs.routing.json")


def load_routing(path: str | None = None) -> dict[str, str]:
    try:
        parsed: object = json.loads(Path(path or routing_path()).read_text())
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(parsed, dict):
        return {}
    return {str(k): str(v) for k, v in cast(dict[object, object], parsed).items()}


def model_for(
    feature: str,
    fallback: str | None = None,
    path: str | None = None,
) -> str | None:
    return load_routing(path).get(feature, fallback)
