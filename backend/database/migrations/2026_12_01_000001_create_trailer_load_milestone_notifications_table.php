<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('trailer_load_milestone_notifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('trailer_load_id')->constrained()->cascadeOnDelete();
            $table->foreignId('recipient_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('recipient_key', 64);
            $table->string('milestone', 32);
            $table->string('status', 16)->default('pending');
            $table->decimal('units_at_trigger', 18, 8);
            $table->decimal('milestone_threshold', 10, 2);
            $table->string('location_name');
            $table->decimal('haul_threshold', 10, 2);
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();

            $table->unique(['trailer_load_id', 'milestone', 'recipient_key'], 'load_milestone_recipient_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trailer_load_milestone_notifications');
    }
};
