namespace Projekt_EMiasto;

public partial class MainPage : ContentPage
{
    private const string MapUserAgent = "ProjektEMiasto/1.0";

    public MainPage()
    {
        InitializeComponent();
    }

    private void OnMapHandlerChanged(object? sender, EventArgs e)
    {
#if WINDOWS
        if (DistrictMap.Handler?.PlatformView is Microsoft.UI.Xaml.Controls.WebView2 webView)
        {
            if (webView.CoreWebView2 is { } core)
                core.Settings.UserAgent = MapUserAgent;
            else
                webView.CoreWebView2Initialized += (_, _) =>
                {
                    if (webView.CoreWebView2 is { } initializedCore)
                        initializedCore.Settings.UserAgent = MapUserAgent;
                };
        }
#elif ANDROID
        if (DistrictMap.Handler?.PlatformView is Android.Webkit.WebView { Settings: { } settings })
            settings.UserAgentString = $"{settings.UserAgentString} {MapUserAgent}";
#elif IOS || MACCATALYST
        if (DistrictMap.Handler?.PlatformView is WebKit.WKWebView webView)
            webView.CustomUserAgent = MapUserAgent;
#endif
    }
}
