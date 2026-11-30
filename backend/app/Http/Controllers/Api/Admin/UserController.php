<?php

namespace App\Http\Controllers\Api\Admin;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreUserRequest;
use App\Http\Requests\Admin\UpdateActiveStatusRequest;
use App\Http\Requests\Admin\UpdateUserRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Notifications\AccountCreated;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Log;
use Throwable;

class UserController extends Controller
{
    public function index(): AnonymousResourceCollection
    {
        return UserResource::collection(
            User::query()->orderBy('name')->orderBy('id')->get(),
        );
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        $user = User::query()->create($request->validated());
        $user->refresh();

        if (in_array($user->role, [UserRole::Driver, UserRole::WarehouseStaff], true)) {
            try {
                $user->notify(new AccountCreated($user->name, $user->email, $user->role));
            } catch (Throwable $exception) {
                // Account creation is already committed; email infrastructure must not undo it.
                Log::error('Account welcome notification could not be queued.', [
                    'user_id' => $user->id,
                    'exception_class' => $exception::class,
                ]);
            }
        }

        return (new UserResource($user))
            ->response()
            ->setStatusCode(201);
    }

    public function show(User $user): UserResource
    {
        return new UserResource($user);
    }

    public function update(UpdateUserRequest $request, User $user): UserResource
    {
        $user->update($request->validated());

        return new UserResource($user->refresh());
    }

    public function updateStatus(
        UpdateActiveStatusRequest $request,
        User $user,
    ): UserResource {
        $user->update($request->validated());

        return new UserResource($user->refresh());
    }
}
