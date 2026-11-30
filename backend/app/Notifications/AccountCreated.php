<?php

namespace App\Notifications;

use App\Enums\UserRole;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class AccountCreated extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public readonly string $name,
        public readonly string $email,
        public readonly UserRole $role,
    ) {
        $this->afterCommit();
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $role = match ($this->role) {
            UserRole::Driver => 'Driver',
            UserRole::WarehouseStaff => 'Warehouse Staff',
        };

        return (new MailMessage)
            ->subject('Welcome to Spring Back Logistics Hub')
            ->greeting("Hello {$this->name},")
            ->line('Your account has been created for Spring Back Logistics Hub.')
            ->line("Assigned role: {$role}")
            ->line("Registered email: {$this->email}")
            ->action('Staff Login', 'https://hub.springbackrecyclingtn.com/login')
            ->line('Please contact your administrator to obtain your password.')
            ->salutation('Spring Back Logistics Hub');
    }
}
