/// Monthly premium, formula v1 (T002 vectors in packages/contracts/test-vectors/premium.json,
/// same rules as packages/contracts/src/premium.ts). Integer centavos only, no floating-point
/// money: centavos = coverage * 7 * (1000 + max(0, age - 25) * 32) * (1000 + (term - 10) * 12)
/// / 100000000, rounded half up.
library;

const String premiumFormulaVersion = 'v1';

const int minAge = 18;
const int maxAge = 65;
const int minCoverage = 500000;
const int maxCoverage = 20000000;
const List<int> termYearsAllowed = [10, 20, 30];

final BigInt _denominator = BigInt.from(100000000);

class PremiumResult {
  const PremiumResult(this.monthlyPremiumCentavos, this.monthlyPremium);
  final int monthlyPremiumCentavos;
  final String monthlyPremium; // "1818.88"
  String get formulaVersion => premiumFormulaVersion;
}

/// Throws [ArgumentError] for inputs outside the contract ranges.
int monthlyPremiumCentavos({required int age, required int coverageAmount, required int termYears}) {
  if (age < minAge || age > maxAge) throw ArgumentError.value(age, 'age', 'must be $minAge to $maxAge');
  if (coverageAmount < minCoverage || coverageAmount > maxCoverage) {
    throw ArgumentError.value(coverageAmount, 'coverageAmount', 'must be $minCoverage to $maxCoverage');
  }
  if (!termYearsAllowed.contains(termYears)) throw ArgumentError.value(termYears, 'termYears', 'must be 10, 20 or 30');
  final ageFactor = BigInt.from(1000 + (age > 25 ? age - 25 : 0) * 32);
  final termFactor = BigInt.from(1000 + (termYears - 10) * 12);
  final numerator = BigInt.from(coverageAmount) * BigInt.from(7) * ageFactor * termFactor;
  final two = BigInt.two;
  return ((two * numerator + _denominator) ~/ (two * _denominator)).toInt();
}

/// "350.00" style money string from centavos.
String formatMoney(int centavos) {
  final sign = centavos < 0 ? '-' : '';
  final abs = centavos.abs();
  return '$sign${abs ~/ 100}.${(abs % 100).toString().padLeft(2, '0')}';
}

PremiumResult computePremium({required int age, required int coverageAmount, required int termYears}) {
  final c = monthlyPremiumCentavos(age: age, coverageAmount: coverageAmount, termYears: termYears);
  return PremiumResult(c, formatMoney(c));
}
