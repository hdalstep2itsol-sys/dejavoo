<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class OperationsReportRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'report_type' => ['required', Rule::in(['transactions', 'loads', 'collection', 'adjustments', 'warehouse', 'forecast_performance'])],
            'period' => ['required', Rule::in(['week', 'month', 'year', 'specific_month', 'custom', 'all'])],
            'month' => ['required_if:period,specific_month', 'nullable', 'date_format:Y-m'],
            'start_date' => ['required_if:period,custom', 'nullable', 'date_format:Y-m-d'],
            'end_date' => ['required_if:period,custom', 'nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'location_id' => ['nullable', 'integer', 'exists:locations,id'],
            'group_by' => ['nullable', Rule::in(['day', 'week', 'month'])],
            'search' => ['nullable', 'string', 'max:191'],
            'scope' => ['nullable', Rule::in(['all', 'selected'])],
            'selected_ids' => ['required_if:scope,selected', 'array', 'max:500'],
            'selected_ids.*' => ['integer', 'min:1', 'distinct'],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator): void {
            if ($this->input('report_type') === 'collection' && $this->input('scope') === 'selected') {
                $validator->errors()->add('scope', 'Record selection is not available for grouped collection summaries.');
            }
        });
    }
}
