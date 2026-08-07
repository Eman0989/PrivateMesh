"""Tests for federated averaging."""

from uuid import uuid4

import pytest
from privatemesh_api.rounds.aggregation import federated_average
from privatemesh_api.rounds.models import (
    LocalModelUpdate,
    LocalModelUpdateCreate,
)


def make_update(
    sample_count: int,
    weights: list[float],
    bias: float,
    loss: float | None = None,
    accuracy: float | None = None,
) -> LocalModelUpdate:
    """Create a model update for aggregation tests."""

    return LocalModelUpdate.from_create(
        experiment_id=uuid4(),
        round_id=uuid4(),
        client_id=uuid4(),
        payload=LocalModelUpdateCreate(
            sample_count=sample_count,
            weights=weights,
            bias=bias,
            training_loss=loss,
            training_accuracy=accuracy,
        ),
    )


def test_fedavg_uses_sample_weighted_parameters() -> None:
    """Larger client datasets should contribute proportionally."""

    first = make_update(
        1000,
        [1.0, 3.0],
        0.1,
    )
    second = make_update(
        3000,
        [3.0, 1.0],
        0.3,
    )

    result = federated_average([first, second])

    assert result.weights == pytest.approx((2.5, 1.5))
    assert result.bias == pytest.approx(0.25)
    assert result.total_sample_count == 4000


def test_fedavg_aggregates_training_metrics() -> None:
    """Training metrics should also use sample weighting."""

    first = make_update(
        1000,
        [1.0],
        0.1,
        loss=0.8,
        accuracy=0.6,
    )
    second = make_update(
        3000,
        [3.0],
        0.3,
        loss=0.4,
        accuracy=0.9,
    )

    result = federated_average([first, second])

    assert result.weighted_training_loss == pytest.approx(0.5)
    assert result.weighted_training_accuracy == pytest.approx(0.825)


def test_fedavg_allows_missing_optional_metrics() -> None:
    """Absent metrics should not prevent model aggregation."""

    first = make_update(
        1000,
        [1.0],
        0.1,
    )
    second = make_update(
        1000,
        [3.0],
        0.3,
    )

    result = federated_average([first, second])

    assert result.weights == pytest.approx((2.0,))
    assert result.weighted_training_loss is None
    assert result.weighted_training_accuracy is None


def test_fedavg_rejects_empty_updates() -> None:
    """Aggregation requires at least one client update."""

    with pytest.raises(
        ValueError,
        match="at least one model update",
    ):
        federated_average([])


def test_fedavg_rejects_mismatched_dimensions() -> None:
    """Every client update must describe the same model."""

    first = make_update(
        1000,
        [1.0, 2.0],
        0.1,
    )
    second = make_update(
        1000,
        [1.0],
        0.1,
    )

    with pytest.raises(
        ValueError,
        match="same weight dimension",
    ):
        federated_average([first, second])


def test_coordinate_median_rejects_outlier_parameters() -> None:
    """A large outlier should not control the coordinate median."""

    from privatemesh_api.rounds.aggregation import coordinate_median

    updates = [
        make_update(1000, [1.0, 10.0], 0.1),
        make_update(1000, [2.0, 20.0], 0.2),
        make_update(1000, [1000.0, -900.0], 50.0),
    ]

    result = coordinate_median(updates)

    assert result.weights == pytest.approx((2.0, 10.0))
    assert result.bias == pytest.approx(0.2)
    assert result.total_sample_count == 3000


def test_coordinate_median_handles_even_client_count() -> None:
    """Even client counts should use the midpoint of the two middle values."""

    from privatemesh_api.rounds.aggregation import coordinate_median

    updates = [
        make_update(1000, [1.0], 0.1),
        make_update(1000, [2.0], 0.2),
        make_update(1000, [8.0], 0.8),
        make_update(1000, [100.0], 10.0),
    ]

    result = coordinate_median(updates)

    assert result.weights == pytest.approx((5.0,))
    assert result.bias == pytest.approx(0.5)


def test_trimmed_mean_removes_extreme_values() -> None:
    """Trimmed mean should discard one low and one high value per coordinate."""

    from privatemesh_api.rounds.aggregation import trimmed_mean

    updates = [
        make_update(1000, [-100.0, 100.0], -10.0),
        make_update(1000, [1.0, 4.0], 0.1),
        make_update(1000, [2.0, 5.0], 0.2),
        make_update(1000, [3.0, 6.0], 0.3),
        make_update(1000, [500.0, -400.0], 20.0),
    ]

    result = trimmed_mean(updates)

    assert result.weights == pytest.approx((2.0, 5.0))
    assert result.bias == pytest.approx(0.2)
    assert result.total_sample_count == 5000


def test_trimmed_mean_requires_three_updates() -> None:
    """The configured trimmed mean needs enough clients to remove both tails."""

    from privatemesh_api.rounds.aggregation import trimmed_mean

    updates = [
        make_update(1000, [1.0], 0.1),
        make_update(1000, [2.0], 0.2),
    ]

    with pytest.raises(
        ValueError,
        match="at least three model updates",
    ):
        trimmed_mean(updates)
