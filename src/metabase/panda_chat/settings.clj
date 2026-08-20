(ns metabase.panda-chat.settings
  "Instance-wide Panda Chat configuration stored in the Metabase application database."
  (:require
   [clojure.string :as str]
   [metabase.settings.core :as setting :refer [defsetting]]
   [metabase.system.core :as system]
   [metabase.util.encryption :as encryption]
   [metabase.util.i18n :refer [deferred-tru]])
  (:import
   (java.net URI)))

(def default-service-url "https://chat.salespanda.app")

(defsetting panda-chat-enabled
  (deferred-tru "Whether the authenticated Panda Chat widget is enabled.")
  :type       :boolean
  :default    false
  :visibility :internal
  :encryption :no
  :export?    false
  :doc        false)

(defsetting panda-chat-service-url
  (deferred-tru "HTTPS origin serving the Panda Chat widget.")
  :type       :string
  :default    default-service-url
  :visibility :internal
  :encryption :no
  :export?    false
  :doc        false)

(defsetting panda-chat-public-key
  (deferred-tru "Public key identifying the Panda Chat widget.")
  :type       :string
  :default    ""
  :visibility :internal
  :encryption :no
  :export?    false
  :doc        false)

(defsetting panda-chat-signing-secret
  (deferred-tru "Secret used to sign short-lived Panda Chat identity tokens.")
  :type       :string
  :visibility :internal
  :sensitive? true
  :encryption :when-encryption-key-set
  :export?    false
  :audit      :no-value
  :doc        false)

(defn signing-secret
  "Return the raw signing secret for in-process JWT signing only."
  []
  (setting/get-value-of-type :string :panda-chat-signing-secret))

(defn issuer
  "Stable identity-provider issuer for this Metabase site."
  []
  (str "urn:metabase:" (system/site-uuid)))

(defn normalize-service-url
  "Validate and normalize a service URL to one exact HTTPS origin."
  [value]
  (try
    (let [uri  (URI. (str/trim (or value "")))
          path (.getRawPath uri)]
      (when-not (and (= "https" (some-> (.getScheme uri) str/lower-case))
                     (not (str/blank? (.getHost uri)))
                     (nil? (.getRawUserInfo uri))
                     (nil? (.getRawQuery uri))
                     (nil? (.getRawFragment uri))
                     (or (str/blank? path) (= "/" path)))
        (throw (ex-info "Panda Chat service URL must be an exact HTTPS origin." {:status-code 400})))
      (str (URI. "https" nil (.getHost uri) (.getPort uri) nil nil nil)))
    (catch clojure.lang.ExceptionInfo e
      (throw e))
    (catch Throwable _
      (throw (ex-info "Panda Chat service URL must be an exact HTTPS origin." {:status-code 400})))))

(defn configuration-valid?
  "Whether the saved configuration can safely issue authenticated widget sessions."
  []
  (and (encryption/default-encryption-enabled?)
       (not (str/blank? (panda-chat-public-key)))
       (not (str/blank? (signing-secret)))
       (try
         (normalize-service-url (panda-chat-service-url))
         true
         (catch Throwable _ false))))

(defn- signing-secret-configured? []
  (and (encryption/default-encryption-enabled?)
       (try
         (not (str/blank? (signing-secret)))
         (catch Throwable _ false))))

(defn csp-origin
  "Return the exact saved widget origin when the configuration is complete, even if disabled."
  []
  (when (configuration-valid?)
    (normalize-service-url (panda-chat-service-url))))

(defn public-configuration
  "Admin-safe configuration. The signing secret is never returned."
  []
  (let [secret-configured? (signing-secret-configured?)]
    {:enabled             (boolean (panda-chat-enabled))
     :baseUrl             (or (not-empty (panda-chat-service-url)) default-service-url)
     :publicKey           (or (panda-chat-public-key) "")
     :issuer              (issuer)
     :signingSecret       (when secret-configured? "********")
     :secretConfigured    secret-configured?
     :encryptionAvailable (encryption/default-encryption-enabled?)}))

(defn save-configuration!
  "Validate and persist an admin configuration, preserving the secret when omitted."
  [{:keys [enabled baseUrl publicKey signingSecret], :as input}]
  (let [base-url        (normalize-service-url baseUrl)
        public-key      (str/trim (or publicKey ""))
        replace-secret? (contains? input :signingSecret)
        new-secret      (when replace-secret? (str/trim (or signingSecret "")))
        effective-secret (if replace-secret?
                           new-secret
                           (when (encryption/default-encryption-enabled?)
                             (signing-secret)))]
    (when (and replace-secret? (str/blank? new-secret))
      (throw (ex-info "Signing secret cannot be blank. Omit it to preserve the saved secret." {:status-code 400})))
    (when (and replace-secret? (not (encryption/default-encryption-enabled?)))
      (throw (ex-info "MB_ENCRYPTION_SECRET_KEY is required before saving a Panda Chat signing secret."
                      {:status-code 400})))
    (when (and enabled
               (or (not (encryption/default-encryption-enabled?))
                   (str/blank? public-key)
                   (str/blank? effective-secret)))
      (throw (ex-info "Panda Chat requires encryption, a public key, and a signing secret before it can be enabled."
                      {:status-code 400})))
    (panda-chat-service-url! base-url)
    (panda-chat-public-key! public-key)
    (when replace-secret?
      (panda-chat-signing-secret! new-secret))
    ;; Set this last so failed validation can never activate a partial configuration.
    (panda-chat-enabled! (boolean enabled))
    (public-configuration)))
