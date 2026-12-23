// los puntos de coin.txt los saque del emblema: son los que pueden tocar el suelo, medidos desde su centro de masa
// gcc -O3 -ffast-math scripts/coin.c -o /tmp/coin -lm && /tmp/coin < scripts/coin.txt > assets/fall.bin
#include <math.h>
#include <stdint.h>
#include <stdio.h>

#define STEP (1.0 / 30000)
#define HAND 0.8
#define FALL 2.86

static const double GRAVITY = 11, STIFF = 160000, DAMP = 150, GRIP = 0.32, INERTIA[3] = {0.13, 0.13, 0.257};
static const double SPIN[3] = {0.763404, 13.585407, 0.899391}, PUSH[3] = {0.393302, 1.169903, 0.130756};

static double at[3] = {0, 3, 0}, q[4] = {1, 0, 0, 0}, v[3], w[3], hull[400][3], R[9];
static int points;

static double soft(double x) { x = fmin(1, fmax(0, x)); return x * x * (3 - 2 * x); }

static void frame(void) {
  double a = q[0], x = q[1], y = q[2], z = q[3];
  double m[9] = {1 - 2 * (y * y + z * z), 2 * (x * y - a * z), 2 * (x * z + a * y), 2 * (x * y + a * z), 1 - 2 * (x * x + z * z), 2 * (y * z - a * x), 2 * (x * z - a * y), 2 * (y * z + a * x), 1 - 2 * (x * x + y * y)};
  for (int i = 0; i < 9; i++) R[i] = m[i];
}

static void move(void) {
  double a = q[0], x = q[1], y = q[2], z = q[3], h = STEP / 2, l = 0;
  for (int i = 0; i < 3; i++) at[i] += v[i] * STEP;
  q[0] += h * (-w[0] * x - w[1] * y - w[2] * z); q[1] += h * (w[0] * a + w[1] * z - w[2] * y);
  q[2] += h * (w[1] * a + w[2] * x - w[0] * z); q[3] += h * (w[2] * a + w[0] * y - w[1] * x);
  for (int i = 0; i < 4; i++) l += q[i] * q[i];
  for (int i = 0; i < 4; i++) q[i] /= sqrt(l);
}

static void fall(void) {
  double force[3] = {0, -GRAVITY, 0}, turn[3] = {0, 0, 0}, spin[3], pull[3];
  int touching = 0;
  frame();
  for (int i = 0; i < points; i++) {
    double *p = hull[i], x = R[0] * p[0] + R[1] * p[1] + R[2] * p[2], y = R[3] * p[0] + R[4] * p[1] + R[5] * p[2], z = R[6] * p[0] + R[7] * p[1] + R[8] * p[2], deep = -(at[1] + y);
    if (deep <= 0) continue;
    double vx = v[0] + w[1] * z - w[2] * y, vy = v[1] + w[2] * x - w[0] * z, vz = v[2] + w[0] * y - w[1] * x;
    double up = fmax(0, STIFF * deep - DAMP * vy), rub = fmin(400, GRIP * up / (sqrt(vx * vx + vz * vz) + 0.02)), fx = -rub * vx, fz = -rub * vz;
    force[0] += fx; force[1] += up; force[2] += fz;
    turn[0] += y * fz - z * up; turn[1] += z * fx - x * fz; turn[2] += x * up - y * fx;
    touching |= up > 0;
  }
  for (int i = 0; i < 3; i++) { spin[i] = R[i] * w[0] + R[3 + i] * w[1] + R[6 + i] * w[2]; pull[i] = R[i] * turn[0] + R[3 + i] * turn[1] + R[6 + i] * turn[2]; }
  double next[3] = {
    spin[0] + STEP * (pull[0] - (INERTIA[2] - INERTIA[1]) * spin[1] * spin[2]) / INERTIA[0],
    spin[1] + STEP * (pull[1] - (INERTIA[0] - INERTIA[2]) * spin[2] * spin[0]) / INERTIA[1],
    spin[2] + STEP * (pull[2] - (INERTIA[1] - INERTIA[0]) * spin[0] * spin[1]) / INERTIA[2],
  };
  for (int i = 0; i < 3; i++) {
    v[i] += force[i] * STEP;
    w[i] = (R[i * 3] * next[0] + R[i * 3 + 1] * next[1] + R[i * 3 + 2] * next[2]) * (touching ? 1 - 0.05 * STEP : 1);
  }
}

int main(void) {
  while (points < 400 && scanf("%lf %lf %lf", &hull[points][0], &hull[points][1], &hull[points][2]) == 3) points++;
  for (int i = 0, last = (HAND + FALL) / STEP; i < last; i++) {
    double t = i * STEP / HAND, late = soft((t - 0.45) / 0.55);
    if (i % 500 == 0) {
      int16_t row[7] = {lrint(at[0] * 8000), lrint(at[1] * 8000), lrint(at[2] * 8000), lrint(q[1] * 32000), lrint(q[2] * 32000), lrint(q[3] * 32000), lrint(q[0] * 32000)};
      fwrite(row, sizeof row, 1, stdout);
    }
    if (t < 1) {
      w[0] = SPIN[0] * late; w[1] = SPIN[1] * soft(t); w[2] = SPIN[2] * late;
      v[0] = PUSH[0] * late; v[1] = PUSH[1] * soft((t - 0.3) / 0.7); v[2] = PUSH[2] * late;
    } else fall();
    move();
  }
}
