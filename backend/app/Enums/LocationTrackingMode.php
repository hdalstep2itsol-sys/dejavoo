<?php

namespace App\Enums;

enum LocationTrackingMode: string
{
    case Live = 'live';
    case Forecast = 'forecast';
}
