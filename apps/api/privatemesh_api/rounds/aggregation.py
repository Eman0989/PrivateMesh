"""Federated model aggregation algorithms."""

from dataclasses import dataclass

from privatemesh_api.rounds.models import LocalModelUpdate


@dataclass(frozen=True, slots=True)
class FedAvgResult:
    """Numerical result produced by federated averaging."""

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


def federated_average(
    updates: list[LocalModelUpdate],
) -> FedAvgResult:
    """Compute sample-weighted federated averaging."""

    if not updates:
        raise ValueError("Federated averaging requires at least one model update.")

    model_dimension = len(updates[0].weights)

    if any(len(update.weights) != model_dimension for update in updates):
        raise ValueError("All model updates must have the same weight dimension.")

    total_sample_count = sum(update.sample_count for update in updates)

    weights = tuple(
        sum(update.weights[index] * update.sample_count for update in updates) / total_sample_count
        for index in range(model_dimension)
    )

    bias = sum(update.bias * update.sample_count for update in updates) / total_sample_count

    return FedAvgResult(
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
