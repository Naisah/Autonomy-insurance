// T080: the Dart premium function passes every T002 vector.
import 'dart:convert';
import 'dart:io';

import 'package:dart_shared/premium.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final data = jsonDecode(File('../contracts/test-vectors/premium.json').readAsStringSync()) as Map<String, dynamic>;
  final vectors = (data['vectors'] as List).cast<Map<String, dynamic>>();

  test('the vector file is the version this code implements', () {
    expect(data['formulaVersion'], premiumFormulaVersion);
    expect(vectors, isNotEmpty);
  });

  for (final v in vectors) {
    test('age ${v['age']}, coverage ${v['coverageAmount']}, term ${v['termYears']}', () {
      final r = computePremium(age: v['age'] as int, coverageAmount: v['coverageAmount'] as int, termYears: v['termYears'] as int);
      expect(r.monthlyPremiumCentavos, v['expectedCentavos']);
      expect(r.monthlyPremium, v['expectedMonthlyPremium']);
    });
  }

  test('rejects inputs outside the contract ranges', () {
    expect(() => monthlyPremiumCentavos(age: 17, coverageAmount: 500000, termYears: 10), throwsArgumentError);
    expect(() => monthlyPremiumCentavos(age: 30, coverageAmount: 499999, termYears: 10), throwsArgumentError);
    expect(() => monthlyPremiumCentavos(age: 30, coverageAmount: 500000, termYears: 15), throwsArgumentError);
  });
}
