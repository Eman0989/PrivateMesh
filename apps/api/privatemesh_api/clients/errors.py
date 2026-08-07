"""Domain errors raised by the federated client service."""


class ClientNotFoundError(LookupError):
    """Raised when a federated client cannot be found."""


class DuplicateClientError(ValueError):
    """Raised when a client key is already registered."""


class ClientRegistrationClosedError(RuntimeError):
    """Raised when an experiment is not accepting clients."""


class ClientStateError(RuntimeError):
    """Raised when an invalid client-state transition is requested."""
