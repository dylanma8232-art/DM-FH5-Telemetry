export const TUNE_DEFAULT_KEY_MAP = {
    tire_pressure_front: ['tires', 'frontPressure'],
    tire_pressure_rear: ['tires', 'rearPressure'],
    tire_camber_front: ['tires', 'frontCamber'],
    tire_camber_rear: ['tires', 'rearCamber'],
    tire_toe_front: ['tires', 'frontToe'],
    tire_toe_rear: ['tires', 'rearToe'],
    caster_front: ['tires', 'frontCaster'],
    spring_front: ['suspension', 'frontSpring'],
    spring_rear: ['suspension', 'rearSpring'],
    damping_front: ['suspension', 'frontDamping'],
    damping_rear: ['suspension', 'rearDamping'],
    rebound_front: ['suspension', 'frontRebound'],
    rebound_rear: ['suspension', 'rearRebound'],
    bump_front: ['suspension', 'frontBump'],
    bump_rear: ['suspension', 'rearBump'],
    arb_front: ['suspension', 'frontARB'],
    arb_rear: ['suspension', 'rearARB'],
    ride_height_front: ['suspension', 'frontRideHeight'],
    ride_height_rear: ['suspension', 'rearRideHeight'],
    diff_accel: ['drivetrain', 'diffAccel'],
    diff_decel: ['drivetrain', 'diffDecel'],
    diff_center: ['drivetrain', 'diffCenter'],
    diff_front_accel: ['drivetrain', 'frontDiffAccel'],
    diff_front_decel: ['drivetrain', 'frontDiffDecel'],
    diff_rear_accel: ['drivetrain', 'rearDiffAccel'],
    diff_rear_decel: ['drivetrain', 'rearDiffDecel'],
    final_drive: ['drivetrain', 'finalDrive'],
    gear_1: ['drivetrain', 'gear1'],
    gear_2: ['drivetrain', 'gear2'],
    gear_3: ['drivetrain', 'gear3'],
    gear_4: ['drivetrain', 'gear4'],
    gear_5: ['drivetrain', 'gear5'],
    gear_6: ['drivetrain', 'gear6'],
    gear_7: ['drivetrain', 'gear7'], gear_8: ['drivetrain', 'gear8'], gear_9: ['drivetrain', 'gear9'], gear_10: ['drivetrain', 'gear10'],
    brake_balance: ['brakes', 'balance'], brake_pressure: ['brakes', 'pressure'],
    downforce_front: ['aero', 'frontDownforce'],
    downforce_rear: ['aero', 'rearDownforce'],
  };

export function gameTarget(parameters, path, raw, delta, relative = false) {
  const parameter = parameters?.find(p => TUNE_DEFAULT_KEY_MAP[p.id]?.join('.') === path);
  if (!parameter?.range || parameter.rangeConfidence === 'vehicle_specific_unknown' || raw == null || raw === '' || !Number.isFinite(Number(raw)) || !Number.isFinite(delta)) return null;
  const {min, max, step} = parameter.range;
  if (!(step > 0)) return null;
  const proposed = Number(raw) + (relative ? Number(raw) * delta / 100 : delta);
  const rounded = min + Math.round((proposed - min) / step) * step;
  return Number(Math.max(min, Math.min(max, rounded)).toFixed(8));
}

