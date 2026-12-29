<?php

namespace App\Http\Requests\Admin;

use App\Enums\LocationRouteType;
use App\Enums\LocationTrackingMode;
use App\Http\Requests\Admin\Concerns\ValidatesLocationRoute;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreLocationRequest extends FormRequest
{
    use ValidatesLocationRoute;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'tracking_mode' => ['sometimes', Rule::enum(LocationTrackingMode::class)],
            'unit_price' => ['required', 'numeric', 'decimal:0,2', Rule::when($this->input('tracking_mode', 'live') === 'forecast', ['in:0,0.0,0.00'], ['gt:0'])],
            'haul_threshold' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
            'early_warning_threshold' => ['nullable', 'numeric', 'gt:0', 'decimal:0,2', 'lt:haul_threshold'],
            'route_type' => ['required', Rule::enum(LocationRouteType::class)],
            'dedicated_driver_id' => ['nullable', 'integer'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $this->validateRouteAssignment($validator, $this->input('route_type'), $this->input('dedicated_driver_id'));
                if ($this->input('tracking_mode', 'live') === 'forecast'
                    && ($this->input('route_type') !== LocationRouteType::Open->value
                        || $this->filled('dedicated_driver_id')
                        || $this->filled('early_warning_threshold'))) {
                    $validator->errors()->add('tracking_mode', 'Forecast locations cannot have live driver or notification settings.');
                }
            },
        ];
    }
}
