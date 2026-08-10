"""Persistence abstractions for federated experiments."""

from threading import RLock
from typing import Protocol
from uuid import UUID

from privatemesh_api.experiments.models import Experiment


class ExperimentRepository(Protocol):
    """Persistence contract required by the experiment service."""

    def create(self, experiment: Experiment) -> Experiment:
        """Store and return a new experiment."""
        ...

    def get(self, experiment_id: UUID) -> Experiment | None:
        """Return an experiment by ID when it exists."""
        ...

    def list_all(self) -> list[Experiment]:
        """Return experiments ordered from newest to oldest."""
        ...

    def save(self, experiment: Experiment) -> Experiment:
        """Insert or replace an experiment."""
        ...


class InMemoryExperimentRepository:
    """Thread-safe in-memory experiment storage for the initial MVP."""

    def __init__(self) -> None:
        self._experiments: dict[UUID, Experiment] = {}
        self._lock = RLock()

    def create(self, experiment: Experiment) -> Experiment:
        """Store and return a new experiment."""

        with self._lock:
            if experiment.id in self._experiments:
                raise ValueError(f"Experiment {experiment.id} already exists.")

            self._experiments[experiment.id] = experiment
            return experiment

    def get(self, experiment_id: UUID) -> Experiment | None:
        """Return an experiment by ID when it exists."""

        with self._lock:
            return self._experiments.get(experiment_id)

    def list_all(self) -> list[Experiment]:
        """Return experiments ordered from newest to oldest."""

        with self._lock:
            return sorted(
                self._experiments.values(),
                key=lambda experiment: experiment.created_at,
                reverse=True,
            )

    def save(self, experiment: Experiment) -> Experiment:
        """Insert or replace an experiment."""

        with self._lock:
            self._experiments[experiment.id] = experiment
            return experiment

    def clear(self) -> None:
        """Remove all experiments, primarily for isolated tests."""

        with self._lock:
            self._experiments.clear()
