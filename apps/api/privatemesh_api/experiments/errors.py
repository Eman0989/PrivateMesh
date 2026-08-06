"""Domain errors raised by the experiment service."""


class ExperimentNotFoundError(LookupError):
    """Raised when an experiment cannot be found."""


class ExperimentStateError(RuntimeError):
    """Raised when an invalid lifecycle transition is requested."""
