"""Federated model aggregation algorithms."""

from dataclasses import dataclass
from statistics import median

from privatemesh_api.experiments.models import AggregationStrategy
from privatemesh_api.rounds.models import LocalModelUpdate

TRIM_FRACTION = 0.20


@dataclass(frozen=True, slots=True)
class AggregationResult:
    """Numerical result produced by a global aggregation strategy."""

    weights: tuple[float, ...]
    bias: float
    total_sample_count: int
    weighted_training_loss: float | None
    weighted_training_accuracy: float | None


def _weighted_optional_metric(
    updates: list[LocalModelUpdate],
    attribute: str,
) -> float | None:
    """Return a sample-weighted optional client metric."""

    available = [update for update in updates if getattr(update, attribute) is not None]

    if not available:
        return None

    sample_count = sum(update.sample_count for update in available)

    return (
        sum(float(getattr(update, attribute)) * update.sample_count for update in available)
        / sample_count
    )


def _validate_updates(
    updates: list[LocalModelUpdate],
) -> tuple[int, int]:
    """Validate compatible local model updates."""

    if not updates:
        raise ValueError("Aggregation requires at least one model update.")

    model_dimension = len(updates[0].weights)

    if any(len(update.weights) != model_dimension for update in updates):
        raise ValueError("All model updates must have the same weight dimension.")

    total_sample_count = sum(update.sample_count for update in updates)

    return model_dimension, total_sample_count


def _build_result(
    updates: list[LocalModelUpdate],
    weights: tuple[float, ...],
    bias: float,
    total_sample_count: int,
) -> AggregationResult:
    """Build the shared aggregation result representation."""

    return AggregationResult(
        weights=weights,
        bias=bias,
        total_sample_count=total_sample_count,
        weighted_training_loss=_weighted_optional_metric(
            updates,
            "training_loss",
        ),
        weighted_training_accuracy=_weighted_optional_metric(
            updates,
            "training_accuracy",
        ),
    )


def federated_average(
    updates: list[LocalModelUpdate],
) -> AggregationResult:
    """Compute sample-weighted federated averaging."""

    model_dimension, total_sample_count = _validate_updates(updates)

    weights = tuple(
        sum(update.weights[index] * update.sample_count for update in updates) / total_sample_count
        for index in range(model_dimension)
    )

    bias = sum(update.bias * update.sample_count for update in updates) / total_sample_count

    return _build_result(
        updates,
        weights,
        bias,
        total_sample_count,
    )


def coordinate_median(
    updates: list[LocalModelUpdate],
) -> AggregationResult:
    """Compute an unweighted coordinate-wise median."""

    model_dimension, total_sample_count = _validate_updates(updates)

    weights = tuple(
        float(median(update.weights[index] for update in updates))
        for index in range(model_dimension)
    )

    bias = float(median(update.bias for update in updates))

    return _build_result(
        updates,
        weights,
        bias,
        total_sample_count,
    )


def _trimmed_coordinate(
    values: list[float],
) -> float:
    """Return a symmetric twenty-percent trimmed mean."""

    if len(values) < 3:
        raise ValueError("Trimmed mean requires at least three model updates.")

    ordered = sorted(values)

    trim_count = max(
        1,
        int(len(ordered) * TRIM_FRACTION),
    )

    if trim_count * 2 >= len(ordered):
        raise ValueError("Trimmed mean would remove all model updates.")

    retained = ordered[trim_count : len(ordered) - trim_count]

    return sum(retained) / len(retained)


def trimmed_mean(
    updates: list[LocalModelUpdate],
) -> AggregationResult:
    """Compute a coordinate-wise symmetric trimmed mean."""

    model_dimension, total_sample_count = _validate_updates(updates)

    if len(updates) < 3:
        raise ValueError("Trimmed mean requires at least three model updates.")

    weights = tuple(
        _trimmed_coordinate([update.weights[index] for update in updates])
        for index in range(model_dimension)
    )

    bias = _trimmed_coordinate([update.bias for update in updates])

    return _build_result(
        updates,
        weights,
        bias,
        total_sample_count,
    )


def aggregate_updates(
    updates: list[LocalModelUpdate],
    strategy: AggregationStrategy,
) -> AggregationResult:
    """Dispatch local updates to the configured strategy."""

    if strategy == AggregationStrategy.FEDAVG:
        return federated_average(updates)

    if strategy == AggregationStrategy.COORDINATE_MEDIAN:
        return coordinate_median(updates)

    if strategy == AggregationStrategy.TRIMMED_MEAN:
        return trimmed_mean(updates)

    raise ValueError(f"Unsupported aggregation strategy: {strategy}")
