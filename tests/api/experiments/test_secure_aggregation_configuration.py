import pytest
from privatemesh_api.experiments.models import (
    Experiment,
    ExperimentCreate,
)
from pydantic import ValidationError


def make_payload(
    **overrides: object,
) -> ExperimentCreate:
    return ExperimentCreate(
        name="Secure aggregation experiment",
        **overrides,
    )


def test_secure_aggregation_is_disabled_by_default() -> None:
    payload = make_payload()

    assert payload.secure_aggregation_enabled is False
    assert payload.secure_aggregation_mask_scale == 1.0


def test_accepts_explicit_secure_aggregation_configuration() -> None:
    payload = make_payload(
        aggregation_strategy="fedavg",
        secure_aggregation_enabled=True,
        secure_aggregation_mask_scale=4.5,
    )

    experiment = Experiment.from_create(
        payload,
    )

    assert experiment.secure_aggregation_enabled is True
    assert experiment.secure_aggregation_mask_scale == 4.5


@pytest.mark.parametrize(
    "mask_scale",
    [
        0,
        -1,
        -0.1,
    ],
)
def test_rejects_invalid_secure_aggregation_mask_scale(
    mask_scale: float,
) -> None:
    with pytest.raises(ValidationError):
        make_payload(
            secure_aggregation_mask_scale=mask_scale,
        )


@pytest.mark.parametrize(
    "aggregation_strategy",
    [
        "coordinate_median",
        "trimmed_mean",
    ],
)
def test_rejects_secure_aggregation_with_non_fedavg_strategy(
    aggregation_strategy: str,
) -> None:
    with pytest.raises(
        ValidationError,
        match="Secure aggregation currently requires FedAvg",
    ):
        make_payload(
            aggregation_strategy=aggregation_strategy,
            minimum_clients=3,
            secure_aggregation_enabled=True,
        )


@pytest.mark.parametrize(
    "aggregation_strategy",
    [
        "coordinate_median",
        "trimmed_mean",
    ],
)
def test_non_fedavg_remains_valid_when_secure_aggregation_is_disabled(
    aggregation_strategy: str,
) -> None:
    payload = make_payload(
        aggregation_strategy=aggregation_strategy,
        minimum_clients=3,
        secure_aggregation_enabled=False,
    )

    assert payload.aggregation_strategy.value == aggregation_strategy
