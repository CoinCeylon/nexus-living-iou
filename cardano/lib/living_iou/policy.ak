//// Fixed numbers from the v1 interface spec (interfaces/README.md).
//// Amounts are integer USD cents and times are POSIX milliseconds.
//// Percentages use floor division.

/// One policy day in milliseconds.
pub const day_ms: Int = 86_400_000

/// Longest allowed order term: 180 days.
pub const max_term_ms: Int = 180 * day_ms

/// Acceptance window after shipment: 10 days.
pub const acceptance_window_ms: Int = 10 * day_ms

/// Share of face value minted to tier-1 as senior units at shipment.
pub const senior_percent: Int = 90

/// One-time reserve reclassification for fully funding the linked PO.
pub const reward_percent: Int = 1

/// A term is valid when it is positive and at most 180 days.
pub fn is_valid_term(term_ms: Int) -> Bool {
  term_ms > 0 && term_ms <= max_term_ms
}

/// Senior units minted at shipment: floor(90% of face).
pub fn senior_units(face_cents: Int) -> Int {
  face_cents * senior_percent / 100
}

/// Reserve locked at shipment: face minus the senior units.
pub fn reserve_units(face_cents: Int) -> Int {
  face_cents - senior_units(face_cents)
}

/// One-time reward moved from reserve to senior: floor(1% of face).
pub fn reward_units(face_cents: Int) -> Int {
  face_cents * reward_percent / 100
}

// Values below come from interfaces/scenario.json.

test max_term_matches_scenario() {
  max_term_ms == 15_552_000_000
}

test acceptance_window_matches_scenario() {
  acceptance_window_ms == 864_000_000
}

test accepts_business_and_live_terms() {
  and {
    is_valid_term(7_776_000_000),
    is_valid_term(600_000),
    is_valid_term(max_term_ms),
  }
}

test rejects_270_day_term() {
  !is_valid_term(270 * day_ms)
}

test rejects_zero_and_negative_terms() {
  !is_valid_term(0) && !is_valid_term(-1)
}

test shipment_split_matches_scenario() {
  and {
    senior_units(10_000_000) == 9_000_000,
    reserve_units(10_000_000) == 1_000_000,
    reward_units(10_000_000) == 100_000,
  }
}

test split_floors_odd_amounts() {
  and {
    senior_units(101) == 90,
    reserve_units(101) == 11,
    reward_units(199) == 1,
  }
}

test scenario_reserve_and_payouts_add_up() {
  let face = 10_000_000
  let deduction = 500_000
  let reserve_left = reserve_units(face) - deduction - reward_units(face)
  let senior_total = senior_units(face) + reward_units(face)
  and {
    reserve_left == 400_000,
    senior_total == 5_100_000 + 3_200_000 + 0 + 800_000,
    5_100_000 + reserve_left == 5_500_000,
    senior_total + reserve_left == 9_500_000,
    senior_total + reserve_left + deduction == face,
  }
}
