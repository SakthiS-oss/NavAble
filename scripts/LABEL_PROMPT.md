# NavAble hazard photo labeling

Review the attached hazard photos. Each photo filename contains its hazard id. Return only a JSON array with one object per image, using this exact shape:

```json
[{"id":"h_...","hazard_type":"stairs","severity":3,"wheelchair_passable":false,"description":"Short factual description of the visible access barrier"}]
```

Use only these hazard types: `stairs`, `steep_slope`, `rough_surface`, `construction`, `narrow_path`, `no_curb_cut`, `heavy_door`, `broken_elevator`, `other`. Severity must be an integer from 1 to 5. Set `wheelchair_passable` to true only when the pictured path appears passable. Describe only what is visible; do not infer a location or unseen conditions. Return valid JSON and nothing else.
