<?php

namespace App\Services;

use App\Data\MappedIpospaysFeedUpdate;
use App\Models\NormalizedTransaction;

class IpospaysFeedUpdateComparator
{
    /** @return array{reason: string, field: string, original: ?string, incoming: ?string}|null */
    public function mismatch(NormalizedTransaction $transaction, MappedIpospaysFeedUpdate $update): ?array
    {
        if ($transaction->transaction_type !== $update->transactionType) {
            return $this->difference('transaction_type_mismatch', 'subEventType', $transaction->transaction_type->value, $update->transactionType->value);
        }
        if ($update->businessAmount !== null && bccomp($transaction->business_amount, $update->businessAmount, 2) !== 0) {
            return $this->difference('amount_mismatch', 'data.amount', $transaction->business_amount, $update->businessAmount);
        }
        if ($update->occurredAt !== null && ! $transaction->occurred_at->equalTo($update->occurredAt)) {
            return $this->difference('timestamp_mismatch', 'data.txDate + data.txTime', $transaction->occurred_at->toIso8601String(), $update->occurredAt->toIso8601String());
        }
        if ($update->tpn === null && $update->termId === null) {
            return null;
        }

        $terminal = $transaction->dejavooTerminal;
        if ($terminal === null) {
            return $this->difference('original_terminal_missing', 'data.tpn / data.termId', null, null);
        }
        if ($update->tpn !== null && $terminal->tpn !== $update->tpn) {
            return $this->difference('tpn_mismatch', 'data.tpn', $terminal->tpn, $update->tpn);
        }
        if ($update->termId !== null && $terminal->term_id !== $update->termId) {
            return $this->difference('terminal_id_mismatch', 'data.termId', $terminal->term_id, $update->termId);
        }

        return null;
    }

    /** @return array{reason: string, field: string, original: ?string, incoming: ?string} */
    private function difference(string $reason, string $field, ?string $original, ?string $incoming): array
    {
        return compact('reason', 'field', 'original', 'incoming');
    }
}
