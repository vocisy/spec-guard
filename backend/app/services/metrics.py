def compute_health_score(
    total_requirements: int,
    critical_open: int,
    warning_open: int,
    info_open: int,
) -> int | None:
    if total_requirements <= 0:
        return None
    weighted_penalty = critical_open * 15 + warning_open * 7 + info_open * 2
    divisor = max(1.0, total_requirements * 0.35)
    normalized_penalty = weighted_penalty / divisor
    score = round(max(0.0, min(100.0, 100.0 - normalized_penalty)))
    return int(score)
