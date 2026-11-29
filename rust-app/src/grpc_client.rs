use bytes::{Buf, BufMut};
use http::uri::PathAndQuery;
use prost_reflect::{DescriptorPool, DynamicMessage, MessageDescriptor, ReflectMessage, Value};
use std::time::Duration;
use tonic::codec::{Codec, DecodeBuf, Decoder, EncodeBuf, Encoder};
use tonic::transport::{Channel, Endpoint};
use tonic::Status;

const FDS_BYTES: &[u8] = include_bytes!("../assets/starlink_fds.pb");

#[derive(Clone, Default)]
struct RawBytesCodec;

#[derive(Clone, Default)]
struct RawEncoder;

#[derive(Clone, Default)]
struct RawDecoder;

impl Encoder for RawEncoder {
    type Item = Vec<u8>;
    type Error = Status;

    fn encode(&mut self, item: Self::Item, dst: &mut EncodeBuf<'_>) -> Result<(), Self::Error> {
        dst.put_slice(&item);
        Ok(())
    }
}

impl Decoder for RawDecoder {
    type Item = Vec<u8>;
    type Error = Status;

    fn decode(&mut self, src: &mut DecodeBuf<'_>) -> Result<Option<Self::Item>, Self::Error> {
        if !src.has_remaining() {
            return Ok(None);
        }
        let len = src.remaining();
        let mut out = vec![0u8; len];
        src.copy_to_slice(&mut out);
        Ok(Some(out))
    }
}

impl Codec for RawBytesCodec {
    type Encode = Vec<u8>;
    type Decode = Vec<u8>;
    type Encoder = RawEncoder;
    type Decoder = RawDecoder;

    fn encoder(&mut self) -> Self::Encoder {
        RawEncoder
    }

    fn decoder(&mut self) -> Self::Decoder {
        RawDecoder
    }
}

pub struct StarlinkGrpcClient {
    address: String,
    req_desc: MessageDescriptor,
    resp_desc: MessageDescriptor,
    channel: Option<Channel>,
}

impl StarlinkGrpcClient {
    pub fn new(address: impl Into<String>) -> Self {
        let pool = DescriptorPool::decode(FDS_BYTES).expect("valid embedded starlink_fds.pb");
        let req_desc = pool
            .get_message_by_name("SpaceX.API.Device.Request")
            .expect("Request descriptor");
        let resp_desc = pool
            .get_message_by_name("SpaceX.API.Device.Response")
            .expect("Response descriptor");
        Self {
            address: address.into(),
            req_desc,
            resp_desc,
            channel: None,
        }
    }

    pub fn set_address(&mut self, address: &str) {
        if self.address != address {
            self.address = address.to_string();
            self.channel = None;
        }
    }

    async fn get_channel(&mut self) -> Result<Channel, String> {
        if let Some(ch) = &self.channel {
            return Ok(ch.clone());
        }
        let uri = format!("http://{}", self.address);
        let endpoint = Endpoint::from_shared(uri)
            .map_err(|e| e.to_string())?
            .connect_timeout(Duration::from_millis(1800));
        let ch = endpoint.connect().await.map_err(|e| e.to_string())?;
        self.channel = Some(ch.clone());
        Ok(ch)
    }

    pub async fn call_field(
        &mut self,
        field_name: &str,
        sub_msg: Option<DynamicMessage>,
        timeout_ms: u64,
    ) -> Result<DynamicMessage, String> {
        let field = self
            .req_desc
            .get_field_by_name(field_name)
            .ok_or_else(|| format!("Unknown request field: {field_name}"))?;
        let mut req_msg = DynamicMessage::new(self.req_desc.clone());
        let sub = match sub_msg {
            Some(m) => m,
            None => {
                let sub_desc = field
                    .kind()
                    .as_message()
                    .ok_or_else(|| format!("Field {field_name} is not a message"))?
                    .clone();
                DynamicMessage::new(sub_desc)
            }
        };
        req_msg.set_field(&field, Value::Message(sub));

        use prost::Message;
        let payload = req_msg.encode_to_vec();

        let ch = self.get_channel().await?;
        let mut grpc = tonic::client::Grpc::new(ch);
        grpc.ready().await.map_err(|e| {
            self.channel = None;
            e.to_string()
        })?;

        let mut req = tonic::Request::new(payload);
        req.set_timeout(Duration::from_millis(timeout_ms));

        let path = PathAndQuery::from_static("/SpaceX.API.Device.Device/Handle");
        let resp = grpc
            .unary(req, path, RawBytesCodec)
            .await
            .map_err(|e| {
                self.channel = None;
                e.to_string()
            })?;

        let resp_bytes = resp.into_inner();
        DynamicMessage::decode(self.resp_desc.clone(), resp_bytes.as_slice())
            .map_err(|e| format!("Decode error: {e}"))
    }

    pub fn req_submessage(&self, field_name: &str) -> Option<DynamicMessage> {
        let f = self.req_desc.get_field_by_name(field_name)?;
        let d = f.kind().as_message()?.clone();
        Some(DynamicMessage::new(d))
    }
}

pub fn msg_field(msg: &DynamicMessage, name: &str) -> Option<DynamicMessage> {
    match msg.get_field_by_name(name)?.as_ref() {
        Value::Message(m) => Some(m.clone()),
        _ => None,
    }
}

pub fn str_field(msg: &DynamicMessage, name: &str) -> String {
    match msg.get_field_by_name(name).as_deref() {
        Some(Value::String(s)) => s.clone(),
        Some(Value::EnumNumber(n)) => {
            if let Some(f) = msg.descriptor().get_field_by_name(name) {
                if let Some(ed) = f.kind().as_enum() {
                    if let Some(v) = ed.get_value(*n) {
                        return v.name().to_string();
                    }
                }
            }
            n.to_string()
        }
        _ => String::new(),
    }
}

pub fn f64_field(msg: &DynamicMessage, name: &str) -> f64 {
    match msg.get_field_by_name(name).as_deref() {
        Some(Value::F32(v)) => *v as f64,
        Some(Value::F64(v)) => *v,
        Some(Value::I32(v)) => *v as f64,
        Some(Value::I64(v)) => *v as f64,
        Some(Value::U32(v)) => *v as f64,
        Some(Value::U64(v)) => *v as f64,
        _ => 0.0,
    }
}

pub fn i64_field(msg: &DynamicMessage, name: &str) -> i64 {
    match msg.get_field_by_name(name).as_deref() {
        Some(Value::I32(v)) => *v as i64,
        Some(Value::I64(v)) => *v,
        Some(Value::U32(v)) => *v as i64,
        Some(Value::U64(v)) => *v as i64,
        _ => 0,
    }
}

pub fn bool_field(msg: &DynamicMessage, name: &str) -> bool {
    match msg.get_field_by_name(name).as_deref() {
        Some(Value::Bool(b)) => *b,
        _ => false,
    }
}

pub fn f32_list(msg: &DynamicMessage, name: &str) -> Vec<f32> {
    match msg.get_field_by_name(name).as_deref() {
        Some(Value::List(items)) => items
            .iter()
            .filter_map(|v| match v {
                Value::F32(x) => Some(*x),
                Value::F64(x) => Some(*x as f32),
                _ => None,
            })
            .collect(),
        _ => Vec::new(),
    }
}

pub fn f64_list(msg: &DynamicMessage, name: &str) -> Vec<f64> {
    match msg.get_field_by_name(name).as_deref() {
        Some(Value::List(items)) => items
            .iter()
            .filter_map(|v| match v {
                Value::F32(x) => Some(*x as f64),
                Value::F64(x) => Some(*x),
                _ => None,
            })
            .collect(),
        _ => Vec::new(),
    }
}

pub fn str_list(msg: &DynamicMessage, name: &str) -> Vec<String> {
    match msg.get_field_by_name(name).as_deref() {
        Some(Value::List(items)) => items
            .iter()
            .filter_map(|v| match v {
                Value::String(s) => Some(s.clone()),
                _ => None,
            })
            .collect(),
        _ => Vec::new(),
    }
}
