interface ExpenseForMapping {
  id: string;
  category: string;
  amount: number;
  date: string;
  description: string;
  vendorName: string;
  voucherType: string;
  vatCode: string;
  ledgerAccount: string;
  paymentMethod: string;
}

export function mapExpenseToFikenPayload(expense: ExpenseForMapping): Record<string, unknown> {
  if (!expense.vendorName || !expense.voucherType || !expense.vatCode || !expense.ledgerAccount || !expense.paymentMethod) {
    throw new Error("Kostnaden mangler regnskapsfelt for Fiken.");
  }
  if (!expense.date || expense.amount <= 0) {
    throw new Error("Kostnaden har ugyldig dato eller beløp.");
  }

  return {
    description: expense.description || expense.category,
    date: expense.date,
    reference: expense.id,
    source: "bilportal",
    metadata: {
      vendorName: expense.vendorName,
      voucherType: expense.voucherType,
      vatCode: expense.vatCode,
      ledgerAccount: expense.ledgerAccount,
      paymentMethod: expense.paymentMethod,
      category: expense.category
    },
    amount: expense.amount
  };
}
