/// Deep links between the main app and the Rewards app (spec 03 section 9.1), over the
/// `autonomy/links` channel that each app's Android MainActivity provides. No plugin needed.
library;

import 'dart:async';

import 'package:flutter/services.dart';

/// The Rewards app's callback; the main app sends a code to this address only.
const String rewardsCallback = 'autonomyrewards://sso/callback';

/// Starts sign-in from the main app's Profile screen.
const String rewardsStart = 'autonomyrewards://sso/start';

/// The main app's authorize screen.
const String mainAuthorize = 'autonomy://sso/authorize';

abstract interface class Links {
  /// The link that started the app, once; null otherwise.
  Future<Uri?> initialLink();

  /// Links that arrive while the app runs.
  Stream<Uri> get links;

  /// Opens another app's link; false when no app handles it.
  Future<bool> open(Uri uri);
}

class ChannelLinks implements Links {
  ChannelLinks({MethodChannel? channel}) : _channel = channel ?? const MethodChannel('autonomy/links') {
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'link' && call.arguments is String) {
        final uri = Uri.tryParse(call.arguments as String);
        if (uri != null) _controller.add(uri);
      }
    });
  }

  final MethodChannel _channel;
  final _controller = StreamController<Uri>.broadcast();

  @override
  Future<Uri?> initialLink() async {
    try {
      final s = await _channel.invokeMethod<String>('initialLink');
      return s == null ? null : Uri.tryParse(s);
    } on MissingPluginException {
      return null; // tests and platforms without the channel
    } on PlatformException {
      return null;
    }
  }

  @override
  Stream<Uri> get links => _controller.stream;

  @override
  Future<bool> open(Uri uri) async {
    try {
      return await _channel.invokeMethod<bool>('open', {'url': uri.toString()}) ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }
}

/// True for `scheme://host/path...`, ignoring the query.
bool isLink(Uri uri, String base) {
  final b = Uri.parse(base);
  return uri.scheme == b.scheme && uri.host == b.host && uri.path == b.path;
}
