<?php

namespace App\Http\Requests\Driver;

use Illuminate\Foundation\Http\FormRequest;

class SwapTrailerLoadRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('trailer_id'))) {
            $this->merge(['trailer_id' => trim($this->input('trailer_id'))]);
        }
    }

    public function rules(): array
    {
        return ['trailer_id' => ['required', 'string', 'max:64']];
    }
}
