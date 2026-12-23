/// Monthly premium, formula v1 (T002 vectors in packages/contracts/test-vectors/premium.json,
/// same rules as packages/contracts/src/premium.ts). Integer centavos only, no floating-point
/// money: centavos = coverage * 7 * (1000 + max(0, age - 25) * 32) * (1000 + (term - 10) * 12)
/// / 100000000, rounded half up. The Admin can save other rate inputs ([PremiumRate], settings
/// key estimate.rate); the same formula then runs on those (customRate vectors).
library;

const String premiumFormulaVersion = 'v1';

const int minAge = 18;
const int maxAge = 65;
const int minCoverage = 500000;
const int maxCoverage = 20000000;
const List<int> termYearsAllowed = [10, 20, 30];

/// Contract EstimateRate: the formula's four inputs and their version.
class PremiumRate {
  const PremiumRate({
    required this.baseRate,
    required this.ageFactorPerYear,
    required this.ageFreeUntil,
    required this.termFactorPerYear,
    required this.formulaVersion,
  });

  /// The rate from GET /settings/estimate-rate, or null when the reply is not a usable rate.
  static PremiumRate? fromJson(Object? json) {
    if (json is! Map) return null;
    final b = json['baseRate'], a = json['ageFactorPerYear'], f = json['ageFreeUntil'], t = json['termFactorPerYear'];
    bool ok(Object? x) => x is num && x.isFinite && x >= 0;
    if (!ok(b) || !ok(a) || !ok(f) || !ok(t)) return null;
    final v = json['formulaVersion'];
    return PremiumRate(
      baseRate: (b as num).toDouble(),
      ageFactorPerYear: (a as num).toDouble(),
      ageFreeUntil: (f as num).toInt(),
      termFactorPerYear: (t as num).toDouble(),
      formulaVersion: v is String ? v : premiumFormulaVersion,
    );
  }

  final double baseRate;
  final double ageFactorPerYear;
  final int ageFreeUntil;
  final double termFactorPerYear;
  final String formulaVersion;
}

/// Formula v1 (spec 02 section 6), the rate until an Admin saves another one.
const PremiumRate defaultRate = PremiumRate(
  baseRate: 0.7,
  ageFactorPerYear: 0.032,
  ageFreeUntil: 25,
  termFactorPerYear: 0.012,
  formulaVersion: premiumFormulaVersion,
);

class PremiumResult {
  const PremiumResult(this.monthlyPremiumCentavos, this.monthlyPremium, [this.formulaVersion = premiumFormulaVersion]);
  final int monthlyPremiumCentavos;
  final String monthlyPremium; // "1818.88"
  final String formulaVersion;
}

/// A decimal rate value as an exact fraction (numerator, denominator), read from its digits.
(BigInt, BigInt) _exact(double x) {
  if (!x.isFinite || x < 0) throw ArgumentError.value(x, 'rate', 'must be a finite number, 0 or more');
  var s = x.toString();
  if (s.contains('e')) s = x.toStringAsFixed(20).replaceFirst(RegExp(r'0+$'), '');
  final parts = s.split('.');
  final frac = parts.length > 1 ? parts[1] : '';
  return (BigInt.parse(parts[0] + frac), BigInt.from(10).pow(frac.length));
}

BigInt _roundHalfUp(BigInt n, BigInt d) => (BigInt.two * n + d) ~/ (BigInt.two * d);

void _check(int age, int coverageAmount, int termYears) {
  if (age < minAge || age > maxAge) throw ArgumentError.value(age, 'age', 'must be $minAge to $maxAge');
  if (coverageAmount < minCoverage || coverageAmount > maxCoverage) {
    throw ArgumentError.value(coverageAmount, 'coverageAmount', 'must be $minCoverage to $maxCoverage');
  }
  if (!termYearsAllowed.contains(termYears)) throw ArgumentError.value(termYears, 'termYears', 'must be 10, 20 or 30');
}

/// Centavos after the base, after the age factor and after the term factor (the premium), each
/// rounded half up once, so the breakdown parts add up to the total.
({int base, int afterAge, int total}) premiumSteps({
  required int age,
  required int coverageAmount,
  required int termYears,
  PremiumRate rate = defaultRate,
}) {
  _check(age, coverageAmount, termYears);
  final (bn, bd) = _exact(rate.baseRate);
  final (an, ad) = _exact(rate.ageFactorPerYear);
  final (tn, td) = _exact(rate.termFactorPerYear);
  final over = age > rate.ageFreeUntil ? age - rate.ageFreeUntil : 0;
  // units x baseRate x 100 centavos = coverage x baseRate / 10
  final baseN = BigInt.from(coverageAmount) * bn;
  final baseD = BigInt.from(10) * bd;
  final ageN = ad + BigInt.from(over) * an;
  final termN = td + BigInt.from(termYears - 10) * tn;
  return (
    base: _roundHalfUp(baseN, baseD).toInt(),
    afterAge: _roundHalfUp(baseN * ageN, baseD * ad).toInt(),
    total: _roundHalfUp(baseN * ageN * termN, baseD * ad * td).toInt(),
  );
}

/// Throws [ArgumentError] for inputs outside the contract ranges.
int monthlyPremiumCentavos({required int age, required int coverageAmount, required int termYears, PremiumRate rate = defaultRate}) =>
    premiumSteps(age: age, coverageAmount: coverageAmount, termYears: termYears, rate: rate).total;

/// "350.00" style money string from centavos.
String formatMoney(int centavos) {
  final sign = centavos < 0 ? '-' : '';
  final abs = centavos.abs();
  return '$sign${abs ~/ 100}.${(abs % 100).toString().padLeft(2, '0')}';
}

PremiumResult computePremium({required int age, required int coverageAmount, required int termYears, PremiumRate rate = defaultRate}) {
  final c = monthlyPremiumCentavos(age: age, coverageAmount: coverageAmount, termYears: termYears, rate: rate);
  return PremiumResult(c, formatMoney(c), rate.formulaVersion);
}
