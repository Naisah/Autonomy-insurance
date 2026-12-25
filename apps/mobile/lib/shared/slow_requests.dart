import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

/// How long a request waits before the app says the server may be starting.
const slowAfter = Duration(seconds: 5);

/// Requests that have waited longer than [slowAfter]. On free hosting a server that went to sleep
/// takes up to a minute to answer its first request; before, the app gave up after 20 seconds and
/// said it could not connect, and until then showed only a spinner.
final slowRequests = ValueNotifier<int>(0);

/// Adds the slow-request watch to [dio] and returns it.
Dio watchSlow(Dio dio) => dio..interceptors.add(_SlowWatch());

class _SlowWatch extends Interceptor {
  static const _key = 'slow-timer';

  void _done(RequestOptions o) {
    final t = o.extra.remove(_key);
    if (t is _Watch) t.stop();
  }

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    options.extra[_key] = _Watch();
    handler.next(options);
  }

  @override
  void onResponse(Response response, ResponseInterceptorHandler handler) {
    _done(response.requestOptions);
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    _done(err.requestOptions);
    handler.next(err);
  }
}

class _Watch {
  _Watch() {
    _timer = Timer(slowAfter, () {
      _counted = true;
      slowRequests.value++;
    });
  }
  late final Timer _timer;
  bool _counted = false;

  void stop() {
    _timer.cancel();
    if (_counted) {
      _counted = false;
      slowRequests.value--;
    }
  }
}

/// A notice at the bottom of every screen while [slowRequests] is above zero.
class SlowServerNotice extends StatelessWidget {
  const SlowServerNotice({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        child,
        ValueListenableBuilder<int>(
          valueListenable: slowRequests,
          builder: (context, n, _) => n == 0
              ? const SizedBox.shrink()
              : Positioned(
                  left: 16,
                  right: 16,
                  bottom: 96,
                  child: Material(
                    key: const Key('slow-server-notice'),
                    elevation: 4,
                    borderRadius: BorderRadius.circular(8),
                    color: Theme.of(context).colorScheme.secondaryContainer,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      child: Text(
                        'Still connecting. The server may be starting up, which can take up to a minute.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Theme.of(context).colorScheme.onSecondaryContainer),
                      ),
                    ),
                  ),
                ),
        ),
      ],
    );
  }
}
