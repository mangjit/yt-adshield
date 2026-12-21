import SwiftUI

final class AdShieldSettings: ObservableObject {
    @AppStorage("enabled") var enabled: Bool = true
    @AppStorage("backgroundPlay") var backgroundPlay: Bool = true
    @AppStorage("sponsorBlock") var sponsorBlock: Bool = true
    @AppStorage("hideShorts") var hideShorts: Bool = false
    @Published var blockedCount: Int = 0
}

struct ContentView: View {
    @StateObject private var settings = AdShieldSettings()
    @State private var showSettings = false

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Color(red: 0.06, green: 0.07, blue: 0.08)
                .ignoresSafeArea()

            YouTubeWebView(settings: settings)
                .ignoresSafeArea(edges: .bottom)

            Button {
                showSettings = true
            } label: {
                Image(systemName: "shield.lefthalf.filled")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundColor(.white)
                    .frame(width: 44, height: 44)
                    .background(Color.red.opacity(0.85))
                    .clipShape(Circle())
                    .shadow(color: .black.opacity(0.4), radius: 6, x: 0, y: 3)
            }
            .padding(.trailing, 14)
            .padding(.bottom, 74)
            .accessibilityLabel("YT AdShield Settings")
        }
        .sheet(isPresented: $showSettings) {
            NavigationView {
                Form {
                    Section(header: Text("Protection Stats")) {
                        HStack {
                            Text("Ads & Promos Blocked (Session)")
                            Spacer()
                            Text("\(settings.blockedCount)")
                                .fontWeight(.bold)
                                .foregroundColor(.red)
                        }
                    }

                    Section(header: Text("Controls")) {
                        Toggle("Enable Ad Blocker", isOn: $settings.enabled)
                        Toggle("Background Audio Playback", isOn: $settings.backgroundPlay)
                        Toggle("SponsorBlock Auto-Skip", isOn: $settings.sponsorBlock)
                        Toggle("Hide Shorts Shelf", isOn: $settings.hideShorts)
                    }
                }
                .navigationTitle("YT AdShield iOS")
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done") { showSettings = false }
                    }
                }
            }
        }
    }
}
