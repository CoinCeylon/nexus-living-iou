//// The order state machine: every spend of the order output.
////
//// Each action computes the one successor datum it allows. The transaction
//// must carry exactly that datum, exactly one order input and one order
//// output, the right claim-token totals in the output, the matching mint or
//// burn, and the signatures the action needs. Because the claim totals and
//// the mint both come from the datum change, the script value always matches
//// the datum.
////
//// Balance list rules (the app must mirror them): a debit that reaches zero
//// removes the entry, a credit updates the entry in place or appends a new
//// one, and settlement adds the leftover reserve to tier-1's entry.

use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/math
use aiken/primitive/bytearray
use cardano/address.{Script, VerificationKey}
use cardano/assets.{AssetName, Assets, PolicyId}
use cardano/transaction.{InlineDatum, Output, OutputReference, Transaction}
use living_iou/policy
use living_iou/types.{
  AcceptAfterDeadline, AcceptOrder, Accepted, AssetClass, Balance, ChildPo,
  FinanceSlice, OrderAction, OrderDatum, Ordered, Paid, PoId, RecordShipment,
  RegisterChildPO, SettleOrder, Shipped, TransferForPO,
}
use living_iou/window.{Window}

/// What an action allows: the one successor datum, the keys that must sign,
/// and any further rule the action needs.
pub type Plan {
  next: OrderDatum,
  signers: List<VerificationKeyHash>,
  rules: Bool,
}

/// Length of a document commitment (Blake2b-256).
pub const commitment_length: Int = 32

// Balances

pub fn balance_of(balances: List<Balance>, holder: VerificationKeyHash) -> Int {
  when list.find(balances, fn(entry) { entry.holder == holder }) is {
    Some(entry) -> entry.cents
    None -> 0
  }
}

pub fn total_of(balances: List<Balance>) -> Int {
  list.foldl(balances, 0, fn(entry, sum) { sum + entry.cents })
}

/// Set one holder's balance. A zero balance removes the entry.
pub fn set_balance(
  balances: List<Balance>,
  holder: VerificationKeyHash,
  cents: Int,
) -> List<Balance> {
  let replaced = if list.any(balances, fn(entry) { entry.holder == holder }) {
    list.map(
      balances,
      fn(entry) {
        if entry.holder == holder {
          Balance { holder, cents }
        } else {
          entry
        }
      },
    )
  } else {
    list.concat(balances, [Balance { holder, cents }])
  }
  list.filter(replaced, fn(entry) { entry.cents > 0 })
}

fn credit(
  balances: List<Balance>,
  holder: VerificationKeyHash,
  cents: Int,
) -> List<Balance> {
  set_balance(balances, holder, balance_of(balances, holder) + cents)
}

fn debit(
  balances: List<Balance>,
  holder: VerificationKeyHash,
  cents: Int,
) -> List<Balance> {
  set_balance(balances, holder, balance_of(balances, holder) - cents)
}

// Datum helpers

fn find_child(datum: OrderDatum, id: PoId) -> Option<ChildPo> {
  list.find(datum.child_pos, fn(child) { child.id == id })
}

fn replace_child(datum: OrderDatum, updated: ChildPo) -> List<ChildPo> {
  list.map(
    datum.child_pos,
    fn(child) {
      if child.id == updated.id {
        updated
      } else {
        child
      }
    },
  )
}

fn is_commitment(bytes: ByteArray) -> Bool {
  bytearray.length(bytes) == commitment_length
}

/// Demo USD paid to a payment key across all outputs of the transaction.
pub fn paid_to(
  outputs: List<Output>,
  key: VerificationKeyHash,
  usd: AssetClass,
) -> Int {
  list.foldl(
    outputs,
    0,
    fn(output, sum) {
      if output.address.payment_credential == VerificationKey(key) {
        sum + assets.quantity_of(output.value, usd.policy_id, usd.asset_name)
      } else {
        sum
      }
    },
  )
}

fn registration_is_open(datum: OrderDatum, win: Window) -> Bool {
  when datum.status is {
    Ordered -> True
    Shipped -> {
      expect Some(accept_by) = datum.accept_by
      window.is_before(win, accept_by)
    }
    _ -> False
  }
}

fn moves_before_maturity(datum: OrderDatum, win: Window) -> Bool {
  expect Some(maturity) = datum.maturity_at
  ( datum.status == Shipped || datum.status == Accepted ) && window.is_before(
    win,
    maturity,
  )
}

// Actions

/// The successor of `datum` under `action`, with the signers and extra rules.
pub fn plan(
  demo_usd: AssetClass,
  datum: OrderDatum,
  action: OrderAction,
  order_name: AssetName,
  win: Window,
  self: Transaction,
) -> Plan {
  let roles = datum.roles
  when action is {
    RecordShipment { shipment_doc_commitment } -> {
      let maturity = win.from + datum.term_ms
      let accept_by = math.min(maturity, win.from + policy.acceptance_window_ms)
      Plan {
        next: OrderDatum {
          ..datum,
          status: Shipped,
          shipped_at: Some(win.from),
          accept_by: Some(accept_by),
          maturity_at: Some(maturity),
          balances: [
            Balance {
              holder: roles.tier1,
              cents: policy.senior_units(datum.face_cents),
            },
          ],
          reserve_cents: policy.reserve_units(datum.face_cents),
          shipment_doc_commitment: Some(shipment_doc_commitment),
        },
        signers: [roles.carrier],
        rules: and {
          (datum.status == Ordered)?,
          is_commitment(shipment_doc_commitment)?,
        },
      }
    }

    RegisterChildPO { po } -> {
      let is_first = po.id.index == 1
      let expected_payer = if is_first {
        roles.tier1
      } else {
        roles.tier2
      }
      let expected_payee = if is_first {
        roles.tier2
      } else {
        roles.tier3
      }
      let parent_is_registered = is_first || find_child(datum, po.parent) != None
      Plan {
        next: OrderDatum {
          ..datum,
          child_pos: list.concat(
            datum.child_pos,
            [
              ChildPo {
                id: po.id,
                parent: po.parent,
                payer: po.payer,
                payee: po.payee,
                cap_cents: po.cap_cents,
                document_commitment: po.document_commitment,
                funded_cents: 0,
              },
            ],
          ),
        },
        signers: [po.payer, po.payee],
        rules: and {
          registration_is_open(datum, win)?,
          (po.id.order_name == order_name)?,
          (po.id.index == 1 || po.id.index == 2)?,
          (po.parent == PoId { order_name, index: po.id.index - 1 })?,
          parent_is_registered?,
          (find_child(datum, po.id) == None)?,
          (po.payer == expected_payer)?,
          (po.payee == expected_payee)?,
          (po.cap_cents > 0)?,
          is_commitment(po.document_commitment)?,
        },
      }
    }

    TransferForPO { po, amount_cents } -> {
      expect Some(child) = find_child(datum, po)
      expect Some(accept_by) = datum.accept_by
      let funded = child.funded_cents + amount_cents
      let payer_balance = balance_of(datum.balances, child.payer)
      let fits_parent = if child.parent.index == 0 {
        True
      } else {
        expect Some(parent) = find_child(datum, child.parent)
        funded <= parent.funded_cents
      }
      let earns_reward = child.id.index == 1 && funded == child.cap_cents && datum.status == Shipped && window.is_before(
        win,
        accept_by,
      ) && !datum.reward_applied
      let reward = if earns_reward {
        policy.reward_units(datum.face_cents)
      } else {
        0
      }
      let moved = datum.balances
        |> debit(child.payer, amount_cents)
        |> credit(child.payee, amount_cents)
      Plan {
        next: OrderDatum {
          ..datum,
          balances: credit(moved, roles.tier1, reward),
          reserve_cents: datum.reserve_cents - reward,
          reward_applied: datum.reward_applied || earns_reward,
          child_pos: replace_child(
            datum,
            ChildPo { ..child, funded_cents: funded },
          ),
        },
        signers: [child.payer],
        rules: and {
          moves_before_maturity(datum, win)?,
          (po.order_name == order_name)?,
          (amount_cents > 0)?,
          (amount_cents <= payer_balance)?,
          (funded <= child.cap_cents)?,
          fits_parent?,
        },
      }
    }

    FinanceSlice { supplier, quote_cents } -> {
      let supplier_balance = balance_of(datum.balances, supplier)
      Plan {
        next: OrderDatum {
          ..datum,
          balances: datum.balances
            |> debit(supplier, supplier_balance)
            |> credit(roles.financier, supplier_balance),
        },
        signers: [supplier, roles.financier],
        rules: and {
          moves_before_maturity(datum, win)?,
          list.has([roles.tier1, roles.tier2, roles.tier3], supplier)?,
          (supplier_balance > 0)?,
          (quote_cents > 0)?,
          (paid_to(self.outputs, supplier, demo_usd) >= quote_cents)?,
        },
      }
    }

    AcceptOrder { inspection_doc_commitment, requested_deduction_cents } -> {
      expect Some(accept_by) = datum.accept_by
      let deduction = math.min(requested_deduction_cents, datum.reserve_cents)
      Plan {
        next: OrderDatum {
          ..datum,
          status: Accepted,
          accepted_at: Some(win.from),
          reserve_cents: datum.reserve_cents - deduction,
          applied_deduction_cents: datum.applied_deduction_cents + deduction,
          inspection_doc_commitment: Some(inspection_doc_commitment),
        },
        signers: [roles.buyer, roles.inspector],
        rules: and {
          (datum.status == Shipped)?,
          window.is_before(win, accept_by)?,
          (requested_deduction_cents >= 0)?,
          is_commitment(inspection_doc_commitment)?,
        },
      }
    }

    AcceptAfterDeadline -> {
      expect Some(accept_by) = datum.accept_by
      Plan {
        next: OrderDatum {
          ..datum,
          status: Accepted,
          accepted_at: Some(win.from),
        },
        signers: [],
        rules: and {
          (datum.status == Shipped)?,
          window.is_at_or_after(win, accept_by)?,
        },
      }
    }

    SettleOrder -> {
      expect Some(maturity) = datum.maturity_at
      let payouts = credit(datum.balances, roles.tier1, datum.reserve_cents)
      Plan {
        next: OrderDatum {
          ..datum,
          status: Paid,
          settled_at: Some(win.from),
          balances: [],
          reserve_cents: 0,
          payouts,
        },
        signers: [roles.buyer],
        rules: and {
          (datum.status == Accepted)?,
          window.is_at_or_after(win, maturity)?,
          list.all(
            payouts,
            fn(payout) {
              paid_to(self.outputs, payout.holder, demo_usd) >= payout.cents
            },
          )?,
        },
      }
    }
  }
}

// Value and mint

fn with_quantity(
  value: Assets,
  policy_id: PolicyId,
  name: AssetName,
  quantity: Int,
) -> Assets {
  if quantity == 0 {
    value
  } else {
    assets.add(value, policy_id, name, quantity)
  }
}

/// What the order output must hold after the action: its ADA, the NFT, and
/// claim tokens matching the successor datum's totals.
pub fn expected_output_value(
  order_hash: PolicyId,
  name: AssetName,
  lovelace: Int,
  next: OrderDatum,
) -> Assets {
  assets.from_lovelace(lovelace)
    |> assets.add(order_hash, name, 1)
    |> with_quantity(next.senior_policy, name, total_of(next.balances))
    |> with_quantity(next.reserve_policy, name, next.reserve_cents)
}

/// The mint (or burn) the action must carry: the change in claim totals.
pub fn expected_mint(
  name: AssetName,
  datum: OrderDatum,
  next: OrderDatum,
) -> Assets {
  assets.zero
    |> with_quantity(
        datum.senior_policy,
        name,
        total_of(next.balances) - total_of(datum.balances),
      )
    |> with_quantity(
        datum.reserve_policy,
        name,
        next.reserve_cents - datum.reserve_cents,
      )
}

fn at_script(output: Output, order_hash: PolicyId) -> Bool {
  output.address.payment_credential == Script(order_hash)
}

/// Senior total + reserve + applied deduction equals face value once shipped.
fn conserves_face_value(next: OrderDatum) -> Bool {
  when next.status is {
    Shipped | Accepted ->
      total_of(next.balances) + next.reserve_cents + next.applied_deduction_cents == next.face_cents
    _ -> True
  }
}

/// Validate one spend of the order output.
pub fn validate(
  demo_usd: AssetClass,
  datum: OrderDatum,
  action: OrderAction,
  own_ref: OutputReference,
  self: Transaction,
) -> Bool {
  expect Some(own) = transaction.find_input(self.inputs, own_ref)
  expect Script(order_hash) = own.output.address.payment_credential
  expect [Pair(name, 1)] = dict.to_pairs(
    assets.tokens(own.output.value, order_hash),
  )
  expect [order_output] = list.filter(
    self.outputs,
    fn(output) { at_script(output, order_hash) },
  )
  expect InlineDatum(raw_datum) = order_output.datum
  expect next: OrderDatum = raw_datum
  expect Some(win) = window.finite(self.validity_range)
  let plan = plan(demo_usd, datum, action, name, win, self)
  let lovelace = assets.lovelace_of(order_output.value)
  and {
    (list.count(self.inputs, fn(input) { at_script(input.output, order_hash) }) == 1)?,
    (order_output.address == own.output.address)?,
    (order_output.reference_script == None)?,
    (next == plan.next)?,
    conserves_face_value(next)?,
    (lovelace >= assets.lovelace_of(own.output.value))?,
    (order_output.value == expected_output_value(
      order_hash,
      name,
      lovelace,
      next,
    ))?,
    (self.mint == expected_mint(name, datum, next))?,
    list.all(plan.signers, fn(key) { list.has(self.extra_signatories, key) })?,
    plan.rules?,
  }
}
