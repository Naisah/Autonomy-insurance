/// Server codes as words: `CriticalIllness` to "Critical illness", `NeedsInfo` to "Needs info".
String words(String code) {
  final spaced = code.replaceAllMapped(RegExp(r'(?<=[a-z])(?=[A-Z])'), (_) => ' ').toLowerCase();
  return spaced.isEmpty ? spaced : spaced[0].toUpperCase() + spaced.substring(1);
}
