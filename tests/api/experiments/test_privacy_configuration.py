import pytest
from pydantic import ValidationError

from privatemesh_api.experiments.models import (
    Experiment,
    ExperimentCreate,
)


def make_payload(
    **overrides: object,
) -> ExperimentCreate:
    return ExperimentCreate(
        name="Privacy experiment",
        **overrides,
    )


def test_privacy_is_disabled_by_default() -> None:
    payload = make_payload()

    assert payload.differential_privacy_enabled is False
    assert payload.clipping_norm == 1.0
    assert payload.noise_multiplier == 0.8
    assert payload.delta == 1e-5


def test_accepts_explicit_privacy_configuration() -> None:
    payload = make_payload(
        differential_privacy_enabled=True,
        clipping_norm=2.5,
        noise_multiplier=1.2,
        delta=1e-6,
    )

    experiment = Experiment.from_create(
        payload,
    )

    assert experiment.differential_privacy_enabled is True
    assert experiment.clipping_norm == 2.5
    assert experiment.noise_multiplier == 1.2
    assert experiment.delta == 1e-6


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("clipping_norm", 0),
        ("clipping_norm", -1),
        ("noise_multiplier", -0.1),
        ("delta", 0),
        ("delta", 1),
    ],
)
def test_rejects_invalid_privacy_configuration(
    field: str,
    value: float,
) -> None:
    with pytest.raises(ValidationError):
        make_payload(
            **{
                field: value,
            },
        )
