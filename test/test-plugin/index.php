<?php  // phpcs:ignore
/**
 * Plugin Name: Test Plugin
 */

defined('ABSPATH') || exit;

add_action(
    'rest_api_init', function () {
        register_rest_route(
            'hello-world/v1',
            '/greet',
            [
                'methods' => 'GET',
                'callback' => function () {
                    return ['message' => 'Hello, World'];
                },
            ]
        );
    }
);
