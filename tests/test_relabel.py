"""Manual imports run entirely on temporary local files; no model/network calls."""

import copy
import json

import pytest

from scripts.relabel import apply_labels, main, write_with_backup


@pytest.fixture
def files(tmp_path):
    hazard = {
        "id": "report1",
        "hazard_type": "stairs",
        "severity": 4,
        "wheelchair_passable": False,
        "description": "User says steps",
        "source": "app",
        "photo": "photos/report1.jpg",
    }
    label = {
        "id": "report1",
        "hazard_type": "rough_surface",
        "severity": 1,
        "wheelchair_passable": True,
        "description": "Model guess",
    }
    hazards, labels = tmp_path / "hazards.json", tmp_path / "labels.json"
    hazards.write_text(json.dumps([hazard]) + "\n")
    labels.write_text(json.dumps([label]))
    return hazards, labels, hazard, label


def test_dry_run_prints_diff_without_touching_files(files, capsys):
    path, labels, _, _ = files
    original = path.read_bytes()
    main([str(labels), "--hazards", str(path), "--dry-run"])
    output = capsys.readouterr().out
    assert "---" in output and "+++" in output and '"suggested"' in output
    assert "no files written" in output
    assert path.read_bytes() == original
    assert not (path.parent / "backups").exists()


def test_default_preserves_all_original_fields_and_makes_exact_backup(files):
    path, labels, hazard, label = files
    original = path.read_bytes()
    main([str(labels), "--hazards", str(path)])
    result = json.loads(path.read_text())[0]
    assert all(result[k] == v for k, v in hazard.items())
    assert result["suggested"] == {k: v for k, v in label.items() if k != "id"}
    backups = list((path.parent / "backups").glob("*.bak"))
    assert len(backups) == 1 and backups[0].read_bytes() == original
    # Reapplying identical suggestions does not create additional backup files.
    main([str(labels), "--hazards", str(path)])
    assert len(list((path.parent / "backups").glob("*.bak"))) == 1


def test_trust_labels_requires_explicit_flag_and_keeps_metadata(files):
    path, labels, hazard, label = files
    main([str(labels), "--hazards", str(path)])
    previous = path.read_bytes()
    main([str(labels), "--hazards", str(path), "--trust-labels"])
    result = json.loads(path.read_text())[0]
    assert all(result[k] == v for k, v in label.items())
    assert result["photo"] == hazard["photo"] and result["source"] == "app"
    assert "suggested" not in result
    backups = list((path.parent / "backups").glob("*.bak"))
    assert len(backups) == 2
    assert previous in [p.read_bytes() for p in backups]


@pytest.mark.parametrize(
    "patch",
    [
        {"severity": True},
        {"severity": 0},
        {"severity": 6},
        {"wheelchair_passable": "yes"},
        {"id": "unknown"},
        {"hazard_type": "lava"},
        {"description": None},
    ],
)
def test_bad_batch_is_rejected_without_partial_writes(files, patch):
    path, labels, _, label = files
    original = path.read_bytes()
    # First label is valid, the second targets a distinct existing report.
    existing = json.loads(path.read_text())
    existing.append({**existing[0], "id": "report2"})
    path.write_text(json.dumps(existing))
    original = path.read_bytes()
    labels.write_text(json.dumps([label, {**label, "id": "report2", **patch}]))
    with pytest.raises(SystemExit):
        main([str(labels), "--hazards", str(path)])
    assert path.read_bytes() == original
    assert not (path.parent / "backups").exists()


def test_apply_does_not_mutate_input_and_does_not_trust_unknown_keys(files):
    _, _, hazard, label = files
    snapshot = copy.deepcopy(hazard)
    result = apply_labels([hazard], [{**label, "path_closed": False}])
    assert hazard == snapshot
    assert "path_closed" not in result[0]
    assert "path_closed" not in result[0]["suggested"]


def test_stale_source_is_never_replaced(files):
    path, _, _, _ = files
    with pytest.raises(ValueError, match="changed"):
        write_with_backup(path, b"stale contents", b"[]")
    assert not (path.parent / "backups").exists()


def test_same_input_and_output_files_rejected(files):
    path, _, _, _ = files
    original = path.read_bytes()
    with pytest.raises(SystemExit):
        main([str(path), "--hazards", str(path)])
    assert path.read_bytes() == original


def test_duplicate_labels_rejected(files):
    _, _, hazard, label = files
    with pytest.raises(ValueError, match="duplicate"):
        apply_labels([hazard], [label, label])


def test_unreviewed_suggestions_do_not_affect_routing():
    from backend.routing import plan
    from tests.test_alternatives import corridors
    from tests.test_personalized_routing import profile

    graph = corridors()
    report = {
        "id": "pending",
        "lat": 38.985,
        "lon": -76.943,
        "hazard_type": "rough_surface",
        "severity": 1,
    }
    args = (graph, (38.985, -76.945), (38.985, -76.941), profile())
    before = plan(*args, [report], grade_data={})
    proposed = apply_labels(
        [report],
        [
            {
                "id": "pending",
                "hazard_type": "stairs",
                "severity": 5,
                "wheelchair_passable": False,
                "description": "Unreviewed guess",
            }
        ],
    )
    after = plan(*args, proposed, grade_data={})
    assert before["profile_route"]["points"] == after["profile_route"]["points"]
    assert before["profile_route"]["cost"] == after["profile_route"]["cost"]
    assert before["profile_route"]["blocked"] == after["profile_route"]["blocked"]
