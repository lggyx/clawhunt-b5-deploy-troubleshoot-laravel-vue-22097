<?php

/** routes/api.php —— API 路由注册。 */

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\DiagController;
use App\Http\Controllers\TaskController;

Route::get('/health', [HealthController::class, 'show'])->name('api.health');

Route::get('/diag', [DiagController::class, 'show'])->name('api.diag');

Route::get('/stats', [TaskController::class, 'stats'])->name('api.stats');

Route::get('/tasks', [TaskController::class, 'index'])->name('api.tasks.index');

Route::post('/tasks', [TaskController::class, 'store'])->name('api.tasks.store');

Route::get('/tasks/{id}', [TaskController::class, 'show'])->whereNumber('id')->name('api.tasks.show');

Route::post('/tasks/{id}/archive', [TaskController::class, 'archive'])->whereNumber('id')->name('api.tasks.archive');
