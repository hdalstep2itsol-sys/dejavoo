<?php

namespace App\Http\Requests\Admin;

use App\Enums\LocationRouteType;
use App\Http\Requests\Admin\Concerns\ValidatesLocationRoute;
use App\Models\Location;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpdateLocationRequest extends FormRequest
{
    use ValidatesLocationRoute;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'unit_price' => ['sometimes', 'required', 'numeric', 'decimal:0,2', Rule::when($this->route('location')?->tracking_mode?->value === 'forecast', ['in:0,0.0,0.00'], ['gt:0'])],
            'haul_threshold' => ['sometimes', 'required', 'numeric', 'gt:0', 'decimal:0,2'],
            'early_warning_threshold' => ['sometimes', 'nullable', 'numeric', 'gt:0', 'decimal:0,2'],
            'route_type' => ['sometimes', 'required', Rule::enum(LocationRouteType::class)],
            'dedicated_driver_id' => ['sometimes', 'nullable', 'integer'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator): void {
                /** @var Location $location */
                $location = $this->route('location');
                $routeType = $this->input('route_type', $location->route_type->value);
                if ($location->tracking_mode->value === 'forecast'
                    && ($routeType !== LocationRouteType::Open->value
                        || $this->filled('dedicated_driver_id')
                        || $this->filled('early_warning_threshold'))) {
                    $validator->errors()->add('route_type', 'Forecast locations cannot have live driver or notification settings.');
                }
                $driverId = match (true) {
                    $this->exists('dedicated_driver_id') => $this->input('dedicated_driver_id'),
                    $routeType === LocationRouteType::Open->value => null,
                    default => $location->dedicated_driver_id,
                };

                $this->validateRouteAssignment(
                    $validator,
                    $routeType,
                    $driverId,
                    $location->dedicated_driver_id,
                );

                $warning = $this->input('early_warning_threshold', $location->early_warning_threshold);
                $haul = $this->input('haul_threshold', $location->haul_threshold);
                if ($warning !== null && is_numeric($warning) && is_numeric($haul)
                    && bccomp((string) $warning, (string) $haul, 2) >= 0) {
                    $validator->errors()->add('early_warning_threshold', 'The early warning must be below the haul threshold.');
                }
            },
        ];
    }
}
