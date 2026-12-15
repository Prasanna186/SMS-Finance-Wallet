package com.smswallet.transactions;

import com.smswallet.accounts.Account;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountTransferService {

    @PersistenceContext
    private EntityManager entityManager;

    /**
     * Records a balanced double-entry internal transfer between two user-owned accounts.
     * Debits the source account and credits the destination account without inflating income or expenses.
     */
    @Transactional
    public Transaction recordInternalTransfer(
        UUID userId,
        UUID fromAccountId,
        UUID toAccountId,
        BigDecimal amount,
        LocalDate date,
        String description,
        boolean creditCardPayment
    ) {
        if (fromAccountId.equals(toAccountId)) {
            throw new IllegalArgumentException("Source and destination accounts must differ.");
        }
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Transfer amount must be positive.");
        }

        Account fromAccount = entityManager.find(Account.class, fromAccountId);
        Account toAccount = entityManager.find(Account.class, toAccountId);
        if (fromAccount == null || !fromAccount.getUserId().equals(userId) || fromAccount.isArchived()) {
            throw new IllegalArgumentException("Source account not found or unauthorized.");
        }
        if (toAccount == null || !toAccount.getUserId().equals(userId) || toAccount.isArchived()) {
            throw new IllegalArgumentException("Destination account not found or unauthorized.");
        }

        String txType = creditCardPayment || "CREDIT_CARD".equals(toAccount.getAccountType())
            ? "CREDIT_CARD_PAYMENT"
            : "TRANSFER";

        UUID txId = UUID.randomUUID();
        Transaction tx = new Transaction();
        tx.setId(txId);
        tx.setUserId(userId);
        tx.setAccountId(fromAccountId);
        tx.setToAccountId(toAccountId);
        tx.setTransferGroupId(UUID.randomUUID());
        tx.setTxType(txType);
        tx.setAmount(amount);
        tx.setCurrency("INR");
        tx.setTxDate(date);
        tx.setMerchant(fromAccount.getName() + " -> " + toAccount.getName());
        tx.setDescription(description != null ? description : "Internal Account Transfer");
        tx.setPaymentMethod("Internal Transfer");
        tx.setSource("MANUAL");
        entityManager.persist(tx);

        LedgerEntry debit = new LedgerEntry();
        debit.setId(UUID.randomUUID());
        debit.setUserId(userId);
        debit.setTransactionId(txId);
        debit.setAccountId(fromAccountId);
        debit.setDebitAmount(amount);
        debit.setCreditAmount(BigDecimal.ZERO);
        debit.setEntryDate(date);
        debit.setEntryKind(txType);
        debit.setMemo(txType + " out -> " + toAccount.getName());
        entityManager.persist(debit);

        LedgerEntry credit = new LedgerEntry();
        credit.setId(UUID.randomUUID());
        credit.setUserId(userId);
        credit.setTransactionId(txId);
        credit.setAccountId(toAccountId);
        credit.setDebitAmount(BigDecimal.ZERO);
        credit.setCreditAmount(amount);
        credit.setEntryDate(date);
        credit.setEntryKind(txType);
        credit.setMemo(txType + " in <- " + fromAccount.getName());
        entityManager.persist(credit);

        return tx;
    }
}
