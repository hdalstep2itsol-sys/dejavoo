<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ipospays_feed_attempts', function (Blueprint $table) {
            $table->id();
            $table->uuid('request_id')->unique();
            $table->foreignId('feed_event_id')->nullable()->constrained('ipospays_feed_events')->nullOnDelete();
            $table->string('provider_event_id', 191)->nullable();
            $table->string('provider_transaction_id', 191)->nullable();
            $table->string('tpn', 64)->nullable();
            $table->string('term_id', 64)->nullable();
            $table->string('request_type', 64)->nullable();
            $table->string('processing_stage', 64);
            $table->string('code', 64);
            $table->unsignedSmallInteger('http_status');
            $table->timestamp('created_at')->useCurrent();

            $table->index(['created_at', 'id']);
            $table->index(['feed_event_id', 'created_at']);
            $table->index(['code', 'created_at']);
            $table->index('provider_transaction_id');
            $table->index('tpn');
            $table->index('term_id');
        });

        Schema::table('ipospays_feed_events', function (Blueprint $table) {
            $table->index(['created_at', 'id'], 'feed_events_received_index');
        });
    }

    public function down(): void
    {
        Schema::table('ipospays_feed_events', function (Blueprint $table) {
            $table->dropIndex('feed_events_received_index');
        });
        Schema::dropIfExists('ipospays_feed_attempts');
    }
};
