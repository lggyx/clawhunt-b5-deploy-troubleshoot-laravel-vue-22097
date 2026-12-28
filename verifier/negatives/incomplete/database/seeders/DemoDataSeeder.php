<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * 演示种子（纯虚构）：从 database/data/demo-data.json 载入 albums/photos/tasks。
 */
class DemoDataSeeder extends Seeder
{
    public function run(): void
    {
        $data = json_decode(
            (string) file_get_contents(database_path('data/demo-data.json')),
            true,
            512,
            JSON_THROW_ON_ERROR
        );

        foreach (['photos', 'tasks'] as $table) {
            DB::table($table)->truncate();

            foreach ($data[$table] ?? [] as $row) {
                DB::table($table)->insert($row);
            }
        }
    }
}
