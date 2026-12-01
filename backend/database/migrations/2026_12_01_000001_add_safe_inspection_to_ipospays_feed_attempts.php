<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ipospays_feed_attempts', function (Blueprint $table) {
            $table->unsignedInteger('payload_bytes')->nullable();
            $table->char('payload_sha256', 64)->nullable();
            $table->longText('sanitized_payload')->nullable();
            $table->string('comparison_reason', 64)->nullable();
            $table->json('comparison_details')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('ipospays_feed_attempts', function (Blueprint $table) {
            $table->dropColumn(['payload_bytes', 'payload_sha256', 'sanitized_payload', 'comparison_reason', 'comparison_details']);
        });
    }
};
