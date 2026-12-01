<?php

namespace App\Services;

class IpospaysFeedPayloadSanitizer
{
    private const SAFE_PATHS = [
        'id', 'eventType', 'subEventType', 'requestType', 'version', 'createdDt',
        'data.transactionId', 'data.tpn', 'data.termId', 'data.TermId',
        'data.amount', 'data.baseAmount', 'data.txDate', 'data.txTime',
        'data.deviceModel', 'data.buildNumber', 'data.txDuration',
        'data.minorChannel', 'data.commMedia',
    ];

    /** @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function sanitize(array $payload): array
    {
        $remaining = 200;

        return $this->walk($payload, '', 0, $remaining);
    }

    /** @param array<array-key, mixed> $values
     * @return array<array-key, mixed>
     */
    private function walk(array $values, string $parent, int $depth, int &$remaining): array
    {
        if ($depth >= 6 || $remaining <= 0) {
            return ['_truncated' => true];
        }

        $result = [];
        foreach ($values as $key => $value) {
            if ($remaining-- <= 0) {
                $result['_truncated'] = true;
                break;
            }
            $safeKey = is_int($key) ? $key : (preg_match('/\A[A-Za-z][A-Za-z0-9_]{0,63}\z/D', $key) ? $key : '_redacted_field_'.$remaining);
            $path = $parent === '' ? (string) $safeKey : $parent.'.'.$safeKey;
            if (is_array($value)) {
                $result[$safeKey] = $this->walk($value, $path, $depth + 1, $remaining);
            } elseif (in_array($path, self::SAFE_PATHS, true) && $this->safeValue($path, $value)) {
                $result[$safeKey] = $value;
            } else {
                $result[$safeKey] = ['_redacted' => true, 'type' => get_debug_type($value)];
            }
        }

        return $result;
    }

    private function safeValue(string $path, mixed $value): bool
    {
        if ($value === null) {
            return true;
        }
        if (in_array($path, ['data.amount', 'data.baseAmount'], true)) {
            return (is_int($value) || is_float($value) || is_string($value))
                && preg_match('/\A-?\d{1,12}(?:\.\d{1,8})?\z/D', (string) $value) === 1;
        }
        if (! is_string($value) || strlen($value) > 191) {
            return false;
        }
        if ($path !== 'data.transactionId' && preg_match('/\A\d{13,19}\z/D', $value)) {
            return false;
        }
        if ($value === '') {
            return true;
        }
        if ($path === 'data.deviceModel') {
            return preg_match('/\A(?:TAS\d{2,5}|Cloud POS|Dejavoo [A-Za-z0-9-]{1,12})\z/D', $value) === 1;
        }
        if ($path === 'data.buildNumber') {
            return preg_match('/\A[0-9A-Za-z._-]{0,32}\z/D', $value) === 1;
        }
        if ($path === 'data.txDuration') {
            return preg_match('/\A[0-9:.]{0,24}\z/D', $value) === 1;
        }
        if (in_array($path, ['data.minorChannel', 'data.commMedia'], true)) {
            return preg_match('/\A[A-Za-z0-9_-]{0,32}\z/D', $value) === 1;
        }
        if (in_array($path, ['createdDt', 'data.txDate', 'data.txTime'], true)) {
            return preg_match('/\A[0-9 :\-]{0,32}\z/D', $value) === 1;
        }

        return preg_match('/\A[A-Za-z0-9_.:\- ]{0,191}\z/D', $value) === 1;
    }
}
