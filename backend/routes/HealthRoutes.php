<?php

// GET / : quick check that the API is running.
Flight::route('GET /', function () {
    Flight::json(['app' => 'DronePilot Services API', 'message' => 'The backend is running.']);
});
