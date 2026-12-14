//// Order transition tests. They follow the shared scenario: $100,000 face,
//// 90-day term, tier-1 -> tier-2 PO of $40,000, tier-2 -> tier-3 PO of
//// $8,000, financing quote $7,880, $5,000 inspection deduction.
//// Each rejection changes one thing in a valid transaction.

use aiken/interval
use cardano/address.{from_verification_key}
use cardano/assets
use cardano/transaction.{NoDatum, Output, Transaction}
use living_iou/fixtures as fx
use living_iou/policy
use living_iou/transition
use living_iou/types.{
  AcceptAfterDeadline, AcceptOrder, Accepted, Balance, ChildPo, ChildPoTerms,
  FinanceSlice, OrderAction, OrderDatum, Ordered, Paid, PoId, RecordShipment,
  RegisterChildPO, SettleOrder, Shipped, TransferForPO,
}

const t0: Int = 1_000_000

const doc: ByteArray =
  #"d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0d0c0"

const day: Int = 86_400_000

const accept_by: Int = 865_000_000

const maturity: Int = 7_777_000_000

fn mint_of(senior: Int, reserve: Int) -> assets.Assets {
  assets.zero
    |> assets.add(fx.senior_policy, fx.nft_name(), senior)
    |> assets.add(fx.reserve_policy, fx.nft_name(), reserve)
}

fn r() {
  fx.roles
}

fn po1_id() -> PoId {
  PoId { order_name: fx.nft_name(), index: 1 }
}

fn po2_id() -> PoId {
  PoId { order_name: fx.nft_name(), index: 2 }
}

fn root_id() -> PoId {
  PoId { order_name: fx.nft_name(), index: 0 }
}

fn po1_terms() -> ChildPoTerms {
  ChildPoTerms {
    id: po1_id(),
    parent: root_id(),
    payer: r().tier1,
    payee: r().tier2,
    cap_cents: 4_000_000,
    document_commitment: doc,
  }
}

fn po2_terms() -> ChildPoTerms {
  ChildPoTerms {
    id: po2_id(),
    parent: po1_id(),
    payer: r().tier2,
    payee: r().tier3,
    cap_cents: 800_000,
    document_commitment: doc,
  }
}

fn child(terms: ChildPoTerms, funded: Int) -> ChildPo {
  ChildPo {
    id: terms.id,
    parent: terms.parent,
    payer: terms.payer,
    payee: terms.payee,
    cap_cents: terms.cap_cents,
    document_commitment: terms.document_commitment,
    funded_cents: funded,
  }
}

fn shipped() -> OrderDatum {
  OrderDatum {
    ..fx.datum(),
    status: Shipped,
    shipped_at: Some(t0),
    accept_by: Some(accept_by),
    maturity_at: Some(maturity),
    balances: [Balance { holder: r().tier1, cents: 9_000_000 }],
    reserve_cents: 1_000_000,
    shipment_doc_commitment: Some(doc),
  }
}

/// Shipped with both child POs registered.
fn registered() -> OrderDatum {
  OrderDatum {
    ..shipped(),
    child_pos: [child(po1_terms(), 0), child(po2_terms(), 0)],
  }
}

/// After tier-1 paid tier-2 $40,000 and earned the reward.
fn tier2_funded() -> OrderDatum {
  OrderDatum {
    ..registered(),
    balances: [
      Balance { holder: r().tier1, cents: 5_100_000 },
      Balance { holder: r().tier2, cents: 4_000_000 },
    ],
    reserve_cents: 900_000,
    reward_applied: True,
    child_pos: [child(po1_terms(), 4_000_000), child(po2_terms(), 0)],
  }
}

/// After tier-2 paid tier-3 $8,000.
fn tier3_funded() -> OrderDatum {
  OrderDatum {
    ..tier2_funded(),
    balances: [
      Balance { holder: r().tier1, cents: 5_100_000 },
      Balance { holder: r().tier2, cents: 3_200_000 },
      Balance { holder: r().tier3, cents: 800_000 },
    ],
    child_pos: [child(po1_terms(), 4_000_000), child(po2_terms(), 800_000)],
  }
}

/// After tier-3 sold its claim to the financier.
fn financed() -> OrderDatum {
  OrderDatum {
    ..tier3_funded(),
    balances: [
      Balance { holder: r().tier1, cents: 5_100_000 },
      Balance { holder: r().tier2, cents: 3_200_000 },
      Balance { holder: r().financier, cents: 800_000 },
    ],
  }
}

/// Accepted with the $5,000 deduction.
fn accepted() -> OrderDatum {
  OrderDatum {
    ..financed(),
    status: Accepted,
    accepted_at: Some(2_000_000),
    reserve_cents: 400_000,
    applied_deduction_cents: 500_000,
    inspection_doc_commitment: Some(doc),
  }
}

fn settled() -> OrderDatum {
  OrderDatum {
    ..accepted(),
    status: Paid,
    settled_at: Some(maturity),
    balances: [],
    reserve_cents: 0,
    payouts: [
      Balance { holder: r().tier1, cents: 5_500_000 },
      Balance { holder: r().tier2, cents: 3_200_000 },
      Balance { holder: r().financier, cents: 800_000 },
    ],
  }
}

fn pays(key: ByteArray, cents: Int) -> Output {
  Output {
    address: from_verification_key(key),
    value: assets.from_lovelace(1_500_000)
      |> assets.add(fx.demo_usd.policy_id, fx.demo_usd.asset_name, cents),
    datum: NoDatum,
    reference_script: None,
  }
}

fn tx(
  datum: OrderDatum,
  next: OrderDatum,
  signers: List<ByteArray>,
  from: Int,
  until: Int,
  extra_outputs: List<Output>,
) -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [fx.order_input(datum)],
    outputs: [fx.order_output(next), ..extra_outputs],
    mint: transition.expected_mint(fx.nft_name(), datum, next),
    extra_signatories: signers,
    validity_range: interval.between(from, until),
  }
}

fn run(datum: OrderDatum, action: OrderAction, self: Transaction) -> Bool {
  transition.validate(
    fx.demo_usd,
    datum,
    action,
    fx.order_input(datum).output_reference,
    self,
  )
}

// RecordShipment

fn ship_action() -> OrderAction {
  RecordShipment { shipment_doc_commitment: doc }
}

fn ship_tx() -> Transaction {
  tx(fx.datum(), shipped(), [r().carrier], t0, t0 + 600_000, [])
}

test ships_order_and_mints_senior_and_reserve() {
  // maturity = t0 + 90 days, accept_by = t0 + 10 days
  let next = OrderDatum {
    ..shipped(),
    accept_by: Some(t0 + 10 * day),
    maturity_at: Some(t0 + 90 * day),
  }
  let self = tx(fx.datum(), next, [r().carrier], t0, t0 + 600_000, [])
  and {
    run(fx.datum(), ship_action(), self),
    self.mint == mint_of(9_000_000, 1_000_000),
  }
}

test ships_with_live_ten_minute_term() {
  let live = OrderDatum { ..fx.datum(), term_ms: 600_000 }
  let next = OrderDatum {
    ..shipped(),
    term_ms: 600_000,
    accept_by: Some(t0 + 600_000),
    maturity_at: Some(t0 + 600_000),
  }
  run(live, ship_action(), tx(live, next, [r().carrier], t0, t0 + 1_000, []))
}

test ship_rejects_wrong_signer() fail {
  let next = OrderDatum {
    ..shipped(),
    accept_by: Some(t0 + 10 * day),
    maturity_at: Some(t0 + 90 * day),
  }
  run(
    fx.datum(),
    ship_action(),
    tx(fx.datum(), next, [r().buyer], t0, t0 + 1_000, []),
  )
}

test ship_rejects_wrong_maturity() {
  let next = OrderDatum { ..shipped(), maturity_at: Some(t0 + 91 * day) }
  !run(
    fx.datum(),
    ship_action(),
    tx(fx.datum(), next, [r().carrier], t0, t0 + 600_000, []),
  )
}

test ship_rejects_wrong_acceptance_deadline() {
  let next = OrderDatum { ..shipped(), accept_by: Some(t0 + 11 * day) }
  !run(
    fx.datum(),
    ship_action(),
    tx(fx.datum(), next, [r().carrier], t0, t0 + 600_000, []),
  )
}

test ship_accepts_valid_transaction() {
  run(fx.datum(), ship_action(), ship_tx())
}

test ship_rejects_second_shipment() fail {
  run(
    shipped(),
    ship_action(),
    tx(shipped(), shipped(), [r().carrier], t0, t0 + 1, []),
  )
}

test ship_rejects_open_window() fail {
  let next = OrderDatum {
    ..shipped(),
    accept_by: Some(t0 + 10 * day),
    maturity_at: Some(t0 + 90 * day),
  }
  let self = Transaction {
    ..tx(fx.datum(), next, [r().carrier], t0, t0 + 1_000, []),
    validity_range: interval.after(t0),
  }
  run(fx.datum(), ship_action(), self)
}

test ship_rejects_extra_senior_mint() {
  let next = OrderDatum {
    ..shipped(),
    accept_by: Some(t0 + 10 * day),
    maturity_at: Some(t0 + 90 * day),
  }
  let self = Transaction {
    ..tx(fx.datum(), next, [r().carrier], t0, t0 + 1_000, []),
    mint: assets.from_asset(fx.senior_policy, fx.nft_name(), 9_000_001)
      |> assets.add(fx.reserve_policy, fx.nft_name(), 1_000_000),
  }
  !run(fx.datum(), ship_action(), self)
}

test ship_rejects_short_commitment() {
  let bad = RecordShipment { shipment_doc_commitment: #"01" }
  !run(fx.datum(), bad, ship_tx())
}

// RegisterChildPO

fn register_tx(
  datum: OrderDatum,
  terms: ChildPoTerms,
  signers: List<ByteArray>,
  until: Int,
) -> Transaction {
  let next = OrderDatum {
    ..datum,
    child_pos: list_concat(datum, child(terms, 0)),
  }
  tx(datum, next, signers, t0, until, [])
}

fn list_concat(datum: OrderDatum, extra: ChildPo) -> List<ChildPo> {
  datum.child_pos |> fn(existing) { do_concat(existing, extra) }
}

fn do_concat(existing: List<ChildPo>, extra: ChildPo) -> List<ChildPo> {
  when existing is {
    [] -> [extra]
    [head, ..tail] -> [head, ..do_concat(tail, extra)]
  }
}

test registers_first_child_in_ordered_state() {
  run(
    fx.datum(),
    RegisterChildPO { po: po1_terms() },
    register_tx(fx.datum(), po1_terms(), [r().tier1, r().tier2], t0 + 1),
  )
}

test registers_second_child_after_first() {
  let with_first = OrderDatum {
    ..shipped(),
    child_pos: [child(po1_terms(), 0)],
  }
  run(
    with_first,
    RegisterChildPO { po: po2_terms() },
    register_tx(with_first, po2_terms(), [r().tier2, r().tier3], t0 + 1),
  )
}

test register_rejects_child_before_parent() {
  !run(
    shipped(),
    RegisterChildPO { po: po2_terms() },
    register_tx(shipped(), po2_terms(), [r().tier2, r().tier3], t0 + 1),
  )
}

test register_rejects_missing_payee_signature() {
  !run(
    fx.datum(),
    RegisterChildPO { po: po1_terms() },
    register_tx(fx.datum(), po1_terms(), [r().tier1], t0 + 1),
  )
}

test register_rejects_po_from_another_order() {
  let foreign = ChildPoTerms {
    ..po1_terms(),
    id: PoId { order_name: #"ff", index: 1 },
    parent: PoId { order_name: #"ff", index: 0 },
  }
  !run(
    fx.datum(),
    RegisterChildPO { po: foreign },
    register_tx(fx.datum(), foreign, [r().tier1, r().tier2], t0 + 1),
  )
}

test register_rejects_wrong_role_pair() {
  let wrong = ChildPoTerms { ..po1_terms(), payee: r().tier3 }
  !run(
    fx.datum(),
    RegisterChildPO { po: wrong },
    register_tx(fx.datum(), wrong, [r().tier1, r().tier3], t0 + 1),
  )
}

test register_rejects_zero_cap() {
  let zero = ChildPoTerms { ..po1_terms(), cap_cents: 0 }
  !run(
    fx.datum(),
    RegisterChildPO { po: zero },
    register_tx(fx.datum(), zero, [r().tier1, r().tier2], t0 + 1),
  )
}

test register_rejects_duplicate_id() {
  let with_first = OrderDatum {
    ..shipped(),
    child_pos: [child(po1_terms(), 0)],
  }
  !run(
    with_first,
    RegisterChildPO { po: po1_terms() },
    register_tx(with_first, po1_terms(), [r().tier1, r().tier2], t0 + 1),
  )
}

test register_rejects_after_acceptance_deadline() {
  !run(
    shipped(),
    RegisterChildPO { po: po1_terms() },
    register_tx(shipped(), po1_terms(), [r().tier1, r().tier2], accept_by + 1),
  )
}

// `interval.between` has an inclusive upper bound, so `deadline - 1` is the
// last millisecond of a window that ends exactly at the deadline.
test register_accepts_window_ending_at_deadline() {
  run(
    shipped(),
    RegisterChildPO { po: po1_terms() },
    register_tx(shipped(), po1_terms(), [r().tier1, r().tier2], accept_by - 1),
  )
}

test register_rejects_when_accepted() {
  !run(
    accepted(),
    RegisterChildPO { po: po1_terms() },
    register_tx(accepted(), po1_terms(), [r().tier1, r().tier2], t0 + 1),
  )
}

// TransferForPO

fn transfer_tx(
  datum: OrderDatum,
  next: OrderDatum,
  signer: ByteArray,
  until: Int,
) -> Transaction {
  tx(datum, next, [signer], t0, until, [])
}

test tier1_pays_tier2_and_earns_reward() {
  let self = transfer_tx(registered(), tier2_funded(), r().tier1, t0 + 1_000)
  and {
    run(
      registered(),
      TransferForPO { po: po1_id(), amount_cents: 4_000_000 },
      self,
    ),
    // 1% of face moves from reserve to senior.
    self.mint == mint_of(100_000, -100_000),
  }
}

test partial_payment_earns_no_reward() {
  let partial = OrderDatum {
    ..registered(),
    balances: [
      Balance { holder: r().tier1, cents: 6_000_000 },
      Balance { holder: r().tier2, cents: 3_000_000 },
    ],
    child_pos: [child(po1_terms(), 3_000_000), child(po2_terms(), 0)],
  }
  run(
    registered(),
    TransferForPO { po: po1_id(), amount_cents: 3_000_000 },
    transfer_tx(registered(), partial, r().tier1, t0 + 1_000),
  )
}

test reward_is_paid_only_once() {
  // Second, closing payment after a first partial one: the reward is not yet
  // applied, so it is earned exactly then. A third payment cannot exist (cap).
  let first = OrderDatum {
    ..registered(),
    balances: [
      Balance { holder: r().tier1, cents: 6_000_000 },
      Balance { holder: r().tier2, cents: 3_000_000 },
    ],
    child_pos: [child(po1_terms(), 3_000_000), child(po2_terms(), 0)],
  }
  run(
    first,
    TransferForPO { po: po1_id(), amount_cents: 1_000_000 },
    transfer_tx(first, tier2_funded(), r().tier1, t0 + 1_000),
  )
}

test transfer_rejects_reward_missing_when_earned() {
  let no_reward = OrderDatum {
    ..tier2_funded(),
    balances: [
      Balance { holder: r().tier1, cents: 5_000_000 },
      Balance { holder: r().tier2, cents: 4_000_000 },
    ],
    reserve_cents: 1_000_000,
    reward_applied: False,
  }
  !run(
    registered(),
    TransferForPO { po: po1_id(), amount_cents: 4_000_000 },
    transfer_tx(registered(), no_reward, r().tier1, t0 + 1_000),
  )
}

test transfer_rejects_over_cap() {
  let over = OrderDatum {
    ..registered(),
    balances: [
      Balance { holder: r().tier1, cents: 3_999_999 },
      Balance { holder: r().tier2, cents: 5_000_001 },
    ],
    child_pos: [child(po1_terms(), 5_000_001), child(po2_terms(), 0)],
  }
  !run(
    registered(),
    TransferForPO { po: po1_id(), amount_cents: 5_000_001 },
    transfer_tx(registered(), over, r().tier1, t0 + 1_000),
  )
}

test transfer_rejects_payer_overdraft() {
  let broke = OrderDatum { ..registered(), balances: [] }
  !run(
    broke,
    TransferForPO { po: po1_id(), amount_cents: 1 },
    transfer_tx(
      broke,
      OrderDatum {
        ..broke,
        balances: [Balance { holder: r().tier2, cents: 1 }],
        child_pos: [child(po1_terms(), 1), child(po2_terms(), 0)],
      },
      r().tier1,
      t0 + 1_000,
    ),
  )
}

test transfer_rejects_wrong_signer() {
  !run(
    registered(),
    TransferForPO { po: po1_id(), amount_cents: 4_000_000 },
    transfer_tx(registered(), tier2_funded(), r().tier2, t0 + 1_000),
  )
}

test transfer_rejects_po_from_another_order() fail {
  let foreign = PoId { order_name: #"ff", index: 1 }
  run(
    registered(),
    TransferForPO { po: foreign, amount_cents: 1 },
    transfer_tx(registered(), tier2_funded(), r().tier1, t0 + 1_000),
  )
}

test tier2_pays_tier3_within_parent_funding() {
  run(
    tier2_funded(),
    TransferForPO { po: po2_id(), amount_cents: 800_000 },
    transfer_tx(tier2_funded(), tier3_funded(), r().tier2, t0 + 1_000),
  )
}

test tier2_cannot_pay_tier3_before_being_funded() {
  let early = OrderDatum {
    ..registered(),
    balances: [
      Balance { holder: r().tier1, cents: 8_200_000 },
      Balance { holder: r().tier2, cents: 0 },
    ],
  }
  // tier-2 has no balance: the payment is rejected.
  !run(
    early,
    TransferForPO { po: po2_id(), amount_cents: 800_000 },
    transfer_tx(early, tier3_funded(), r().tier2, t0 + 1_000),
  )
}

test tier2_cannot_pass_more_than_it_received_on_parent() {
  // tier-2 holds senior units bought elsewhere but the parent PO is only
  // partly funded: the child may not exceed the parent's funded amount.
  let parent_small = OrderDatum {
    ..tier2_funded(),
    child_pos: [child(po1_terms(), 500_000), child(po2_terms(), 0)],
  }
  !run(
    parent_small,
    TransferForPO { po: po2_id(), amount_cents: 800_000 },
    transfer_tx(parent_small, tier3_funded(), r().tier2, t0 + 1_000),
  )
}

test transfer_rejects_at_maturity() {
  !run(
    tier2_funded(),
    TransferForPO { po: po2_id(), amount_cents: 800_000 },
    transfer_tx(tier2_funded(), tier3_funded(), r().tier2, maturity + 1),
  )
}

test transfer_rejects_when_paid() {
  !run(
    settled(),
    TransferForPO { po: po2_id(), amount_cents: 1 },
    transfer_tx(settled(), settled(), r().tier2, t0 + 1_000),
  )
}

// FinanceSlice

fn finance_tx(datum: OrderDatum, next: OrderDatum, quote: Int) -> Transaction {
  tx(
    datum,
    next,
    [r().tier3, r().financier],
    t0,
    t0 + 1_000,
    [pays(r().tier3, quote)],
  )
}

test financier_buys_tier3_claim_atomically() {
  run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 788_000 },
    finance_tx(tier3_funded(), financed(), 788_000),
  )
}

test finance_rejects_missing_payment_to_supplier() {
  let no_payment = Transaction {
    ..finance_tx(tier3_funded(), financed(), 788_000),
    outputs: [fx.order_output(financed())],
  }
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 788_000 },
    no_payment,
  )
}

test finance_rejects_underpayment() {
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 788_000 },
    finance_tx(tier3_funded(), financed(), 787_999),
  )
}

test finance_rejects_zero_quote() {
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 0 },
    finance_tx(tier3_funded(), financed(), 0),
  )
}

test finance_rejects_missing_supplier_signature() {
  let unsigned = Transaction {
    ..finance_tx(tier3_funded(), financed(), 788_000),
    extra_signatories: [r().financier],
  }
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 788_000 },
    unsigned,
  )
}

test finance_rejects_missing_financier_signature() {
  let unsigned = Transaction {
    ..finance_tx(tier3_funded(), financed(), 788_000),
    extra_signatories: [r().tier3],
  }
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 788_000 },
    unsigned,
  )
}

test finance_rejects_partial_claim_move() {
  let partial = OrderDatum {
    ..tier3_funded(),
    balances: [
      Balance { holder: r().tier1, cents: 5_100_000 },
      Balance { holder: r().tier2, cents: 3_200_000 },
      Balance { holder: r().tier3, cents: 400_000 },
      Balance { holder: r().financier, cents: 400_000 },
    ],
  }
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 788_000 },
    finance_tx(tier3_funded(), partial, 788_000),
  )
}

test finance_rejects_supplier_without_balance() {
  !run(
    financed(),
    FinanceSlice { supplier: r().tier3, quote_cents: 1 },
    finance_tx(financed(), financed(), 1),
  )
}

test finance_rejects_buyer_as_supplier() {
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().buyer, quote_cents: 1 },
    finance_tx(tier3_funded(), financed(), 1),
  )
}

test finance_rejects_after_maturity() {
  let late = Transaction {
    ..finance_tx(tier3_funded(), financed(), 788_000),
    validity_range: interval.between(maturity, maturity + 1_000),
  }
  !run(
    tier3_funded(),
    FinanceSlice { supplier: r().tier3, quote_cents: 788_000 },
    late,
  )
}

// AcceptOrder

fn accept_action(deduction: Int) -> OrderAction {
  AcceptOrder {
    inspection_doc_commitment: doc,
    requested_deduction_cents: deduction,
  }
}

fn accept_tx(datum: OrderDatum, next: OrderDatum, until: Int) -> Transaction {
  tx(datum, next, [r().buyer, r().inspector], 2_000_000, until, [])
}

test accepts_with_inspection_deduction_and_burns_reserve() {
  let self = accept_tx(financed(), accepted(), 2_600_000)
  and {
    run(financed(), accept_action(500_000), self),
    self.mint == mint_of(0, -500_000),
  }
}

test accept_caps_deduction_at_reserve() {
  let big = OrderDatum {
    ..accepted(),
    reserve_cents: 0,
    applied_deduction_cents: 900_000,
  }
  run(
    financed(),
    accept_action(5_000_000),
    accept_tx(financed(), big, 2_600_000),
  )
}

test accept_rejects_missing_inspector() {
  !run(
    financed(),
    accept_action(500_000),
    Transaction {
      ..accept_tx(financed(), accepted(), 2_600_000),
      extra_signatories: [r().buyer],
    },
  )
}

test accept_rejects_after_deadline() {
  !run(
    financed(),
    accept_action(500_000),
    accept_tx(financed(), accepted(), accept_by + 1),
  )
}

test accept_rejects_wrong_deduction() {
  !run(
    financed(),
    accept_action(500_000),
    accept_tx(
      financed(),
      OrderDatum {
        ..accepted(),
        reserve_cents: 500_000,
        applied_deduction_cents: 400_000,
      },
      2_600_000,
    ),
  )
}

test accept_rejects_negative_deduction() {
  !run(
    financed(),
    accept_action(-1),
    accept_tx(financed(), accepted(), 2_600_000),
  )
}

test accept_rejects_when_already_accepted() {
  !run(
    accepted(),
    accept_action(0),
    accept_tx(accepted(), accepted(), 2_600_000),
  )
}

// AcceptAfterDeadline

fn auto_accepted() -> OrderDatum {
  OrderDatum { ..financed(), status: Accepted, accepted_at: Some(accept_by) }
}

test anyone_accepts_after_deadline_with_zero_deduction() {
  run(
    financed(),
    AcceptAfterDeadline,
    tx(financed(), auto_accepted(), [], accept_by, accept_by + 1_000, []),
  )
}

test auto_accept_rejects_one_ms_early() {
  !run(
    financed(),
    AcceptAfterDeadline,
    tx(financed(), auto_accepted(), [], accept_by - 1, accept_by + 1_000, []),
  )
}

test auto_accept_rejects_a_deduction() {
  let deducted = OrderDatum {
    ..auto_accepted(),
    reserve_cents: 400_000,
    applied_deduction_cents: 500_000,
  }
  !run(
    financed(),
    AcceptAfterDeadline,
    tx(financed(), deducted, [], accept_by, accept_by + 1_000, []),
  )
}

test auto_accept_rejects_when_ordered() fail {
  run(
    fx.datum(),
    AcceptAfterDeadline,
    tx(fx.datum(), auto_accepted(), [], accept_by, accept_by + 1_000, []),
  )
}

// SettleOrder

fn settle_tx(from: Int, outputs: List<Output>) -> Transaction {
  tx(accepted(), settled(), [r().buyer], from, from + 1_000, outputs)
}

fn full_payouts() -> List<Output> {
  [
    pays(r().tier1, 5_500_000),
    pays(r().tier2, 3_200_000),
    pays(r().financier, 800_000),
  ]
}

test settles_scenario_payouts_and_burns_claims() {
  let self = settle_tx(maturity, full_payouts())
  and {
    run(accepted(), SettleOrder, self),
    self.mint == mint_of(-9_100_000, -400_000),
  }
}

test settle_rejects_one_ms_before_maturity() {
  !run(accepted(), SettleOrder, settle_tx(maturity - 1, full_payouts()))
}

test settle_rejects_early_settlement_from_shipped() {
  !run(financed(), SettleOrder, settle_tx(maturity, full_payouts()))
}

test settle_rejects_short_payout_to_tier1() {
  !run(
    accepted(),
    SettleOrder,
    settle_tx(
      maturity,
      [
        pays(r().tier1, 5_100_000),
        pays(r().tier2, 3_200_000),
        pays(r().financier, 800_000),
      ],
    ),
  )
}

test settle_rejects_missing_financier_payout() {
  !run(
    accepted(),
    SettleOrder,
    settle_tx(
      maturity,
      [pays(r().tier1, 5_500_000), pays(r().tier2, 3_200_000)],
    ),
  )
}

test settle_rejects_missing_buyer_signature() {
  !run(
    accepted(),
    SettleOrder,
    Transaction { ..settle_tx(maturity, full_payouts()), extra_signatories: [] },
  )
}

test settle_rejects_second_payout() {
  !run(
    settled(),
    SettleOrder,
    tx(
      settled(),
      settled(),
      [r().buyer],
      maturity,
      maturity + 1_000,
      full_payouts(),
    ),
  )
}

test settle_rejects_dropping_order_nft() fail {
  let burnt = Transaction {
    ..settle_tx(maturity, full_payouts()),
    outputs: full_payouts(),
  }
  // No order output at all: the validator expects exactly one.
  run_safe(accepted(), burnt)
}

fn run_safe(datum: OrderDatum, self: Transaction) -> Bool {
  // An absent order output makes validation crash, which counts as rejection.
  transition.validate(
    fx.demo_usd,
    datum,
    SettleOrder,
    fx.order_input(datum).output_reference,
    self,
  )
}

test settle_keeps_child_po_history() {
  settled().child_pos == accepted().child_pos
}

test scenario_settlement_totals() {
  transition.total_of(settled().payouts) == 9_500_000
}

test shipped_total_equals_face() {
  transition.total_of(shipped().balances) + shipped().reserve_cents == policy.senior_units(
    fx.face_cents,
  ) + policy.reserve_units(fx.face_cents)
}

// Cross-cutting

test rejects_changed_role_keys() {
  let hijacked = OrderDatum {
    ..tier2_funded(),
    roles: types.Roles {
      ..r(),
      buyer: #"abababababababababababababababababababababababababababababab",
    },
  }
  !run(
    registered(),
    TransferForPO { po: po1_id(), amount_cents: 4_000_000 },
    transfer_tx(registered(), hijacked, r().tier1, t0 + 1_000),
  )
}

test rejects_two_order_inputs() {
  let second = fx.order_input(registered())
  let two = Transaction {
    ..transfer_tx(registered(), tier2_funded(), r().tier1, t0 + 1_000),
    inputs: [
      fx.order_input(registered()),
      transaction.Input {
        output_reference: transaction.OutputReference {
          transaction_id: #"c3c3",
          output_index: 1,
        },
        output: second.output,
      },
    ],
  }
  !run(
    registered(),
    TransferForPO { po: po1_id(), amount_cents: 4_000_000 },
    two,
  )
}

test rejects_order_output_to_another_address() fail {
  let stolen = Transaction {
    ..transfer_tx(registered(), tier2_funded(), r().tier1, t0 + 1_000),
    outputs: [
      Output {
        ..fx.order_output(tier2_funded()),
        address: from_verification_key(r().tier1),
      },
    ],
  }
  run_transfer(stolen)
}

fn run_transfer(self: Transaction) -> Bool {
  run(
    registered(),
    TransferForPO { po: po1_id(), amount_cents: 4_000_000 },
    self,
  )
}

test rejects_draining_the_order_ada() {
  let drained = Transaction {
    ..transfer_tx(registered(), tier2_funded(), r().tier1, t0 + 1_000),
    outputs: [
      Output {
        ..fx.order_output(tier2_funded()),
        value: transition.expected_output_value(
          fx.order_policy,
          fx.nft_name(),
          1_000_000,
          tier2_funded(),
        ),
      },
    ],
  }
  !run_transfer(drained)
}

test rejects_ordered_state_transfer() fail {
  run(
    fx.datum(),
    TransferForPO { po: po1_id(), amount_cents: 1 },
    tx(fx.datum(), fx.datum(), [r().tier1], t0, t0 + 1, []),
  )
}

test ordered_status_value_is_initial() {
  fx.datum().status == Ordered
}
