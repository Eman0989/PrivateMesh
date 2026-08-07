"""Domain errors for federated training rounds."""


class RoundNotFoundError(LookupError):
    """Raised when a training round cannot be found."""


class DuplicateRoundError(ValueError):
    """Raised when an experiment already contains a round number."""


class DuplicateUpdateError(ValueError):
    """Raised when a client submits more than one update per round."""


class RoundStateError(RuntimeError):
    """Raised when a round operation is invalid for its current state."""


class InsufficientReadyClientsError(RuntimeError):
    """Raised when too few clients are ready to start a round."""


class RoundParticipantError(ValueError):
    """Raised when a client is not a participant in a round."""


class ModelDimensionError(ValueError):
    """Raised when model updates use incompatible dimensions."""


class SampleCountError(ValueError):
    """Raised when a submitted sample count is invalid."""


class AggregationNotFoundError(LookupError):
    """Raised when a round has no aggregated global model."""


class DuplicateAggregationError(ValueError):
    """Raised when a round has already produced a global model."""
