//// Validity-window helpers. Every action needs a finite window, read as the
//// half-open range `[from, until)` in POSIX milliseconds.

use aiken/interval.{Finite, Interval, IntervalBound}

/// A finite validity window `[from, until)`.
pub type Window {
  from: Int,
  until: Int,
}

/// The window of a validity range, or `None` when either end is infinite.
/// Exclusive lower and inclusive upper bounds are normalised so the result is
/// always the half-open `[from, until)`.
pub fn finite(range: Interval) -> Option<Window> {
  when range is {
    Interval {
      lower_bound: IntervalBound {
        bound_type: Finite(lower),
        is_inclusive: lower_inclusive,
      },
      upper_bound: IntervalBound {
        bound_type: Finite(upper),
        is_inclusive: upper_inclusive,
      },
    } -> {
      let from = if lower_inclusive {
        lower
      } else {
        lower + 1
      }
      let until = if upper_inclusive {
        upper + 1
      } else {
        upper
      }
      Some(Window { from, until })
    }
    _ -> None
  }
}

/// Before-deadline action: the whole window ends at or before `deadline`.
pub fn is_before(window: Window, deadline: Int) -> Bool {
  window.until <= deadline
}

/// At-or-after action: the whole window starts at or after `deadline`.
pub fn is_at_or_after(window: Window, deadline: Int) -> Bool {
  window.from >= deadline
}

test finite_reads_ledger_style_range() {
  finite(interval.between(10, 20)) == Some(Window { from: 10, until: 21 })
}

test finite_reads_half_open_range() {
  let range = Interval {
    lower_bound: IntervalBound { bound_type: Finite(10), is_inclusive: True },
    upper_bound: IntervalBound { bound_type: Finite(20), is_inclusive: False },
  }
  finite(range) == Some(Window { from: 10, until: 20 })
}

test finite_normalises_exclusive_lower_bound() {
  finite(interval.entirely_between(10, 20)) == Some(
    Window { from: 11, until: 20 },
  )
}

test finite_rejects_open_ends() {
  and {
    finite(interval.everything) == None,
    finite(interval.after(10)) == None,
    finite(interval.before(10)) == None,
  }
}

test deadline_boundaries() {
  let deadline = 1_000
  and {
    is_before(Window { from: 0, until: deadline }, deadline),
    !is_before(Window { from: 0, until: deadline + 1 }, deadline),
    is_at_or_after(Window { from: deadline, until: deadline + 10 }, deadline),
    !is_at_or_after(
      Window { from: deadline - 1, until: deadline + 10 },
      deadline,
    ),
  }
}
